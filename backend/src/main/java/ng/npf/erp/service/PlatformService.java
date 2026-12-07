package ng.npf.erp.service;

import ng.npf.erp.common.ApiException;
import ng.npf.erp.common.AuthUser;
import ng.npf.erp.common.Env;
import ng.npf.erp.domain.Domain.*;
import ng.npf.erp.infra.EventsBus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.*;

import static ng.npf.erp.service.Notifier.map;

/** Super Admin access modes (DIRECT / AUDITED) and timed zone entry. */
@Service
public class PlatformService {
  public static final String MODE = "superAdminMode", ZONE_MINUTES = "zoneSessionMinutes", MAP_ATTRIBUTION = "mapAttribution";
  private final JdbcTemplate jdbc; private final Env env; private final ZoneSessionRepo zones; private final OrgNodeRepo nodes;
  private final UserRepo users; private final AuditService audit; private final EventsBus bus; private final Notifier notifier;

  public PlatformService(JdbcTemplate jdbc, Env env, ZoneSessionRepo zones, OrgNodeRepo nodes, UserRepo users, AuditService audit, EventsBus bus, Notifier notifier) {
    this.jdbc = jdbc; this.env = env; this.zones = zones; this.nodes = nodes; this.users = users; this.audit = audit; this.bus = bus; this.notifier = notifier;
  }

  private String setting(String key) {
    List<String> v = jdbc.queryForList("SELECT value::text FROM platform_setting WHERE key = ?", String.class, key);
    return v.isEmpty() ? null : v.get(0);
  }
  public void putSetting(String key, String jsonValue, UUID by) {
    jdbc.update("INSERT INTO platform_setting(key, value, updated_by_id, updated_at) VALUES (?, ?::jsonb, ?, now()) " +
        "ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by_id = EXCLUDED.updated_by_id, updated_at = now()", key, jsonValue, by);
  }
  public void putSettingIfAbsent(String key, String jsonValue) {
    jdbc.update("INSERT INTO platform_setting(key, value) VALUES (?, ?::jsonb) ON CONFLICT (key) DO NOTHING", key, jsonValue);
  }

  public String mode() { return "\"DIRECT\"".equals(setting(MODE)) ? "DIRECT" : "AUDITED"; }
  public int zoneMinutes() {
    try { int n = Integer.parseInt(Objects.requireNonNullElse(setting(ZONE_MINUTES), "0")); return n > 0 ? n : env.zoneSessionDefaultMinutes; }
    catch (NumberFormatException e) { return env.zoneSessionDefaultMinutes; }
  }
  public Optional<ZoneAccessSession> activeZoneSession(UUID userId) {
    return zones.findFirstByUserIdAndEndedAtIsNullAndExpiresAtAfterOrderByStartedAtDesc(userId, Instant.now());
  }

  private Map<String, Object> withZoneName(ZoneAccessSession zs) {
    Map<String, Object> m = map("id", zs.id, "userId", zs.userId, "zoneNodeId", zs.zoneNodeId, "zonePath", zs.zonePath, "reason", zs.reason,
        "emergency", zs.emergency, "reviewRequired", zs.reviewRequired, "startedAt", zs.startedAt, "expiresAt", zs.expiresAt, "endedAt", zs.endedAt);
    m.put("zoneName", nodes.findById(zs.zoneNodeId).map(n -> n.name).orElse("Zone"));
    return m;
  }

  public Map<String, Object> state(AuthUser u) {
    Map<String, Object> zs = null;
    if (u.is("SUPER_ADMIN")) zs = activeZoneSession(u.id()).map(this::withZoneName).orElse(null);
    return map("mode", mode(), "zoneSessionMinutes", zoneMinutes(), "zoneSession", zs);
  }

  public Map<String, Object> setMode(AuthUser u, String mode, String reason) {
    u.require("SUPER_ADMIN");
    if (!"DIRECT".equals(mode) && !"AUDITED".equals(mode)) throw ApiException.bad("Invalid mode");
    String prev = mode();
    putSetting(MODE, "\"" + mode + "\"", u.id());
    audit.record(new AuditService.Entry("platform.mode_changed").actor(u).target("PlatformSetting", MODE).reason(reason).data("from", prev, "to", mode));
    bus.emit("platform.mode", null, null, true, map("mode", mode));
    return map("mode", mode);
  }

  /** Map attribution line (bottom-right of every map). Stored as entered; browsers render it through an allow-list sanitiser. Blank = default. */
  public Map<String, Object> mapAttribution() {
    String v = setting(MAP_ATTRIBUTION);
    String html = null;
    if (v != null) { try { html = new com.fasterxml.jackson.databind.ObjectMapper().readValue(v, String.class); } catch (Exception e) { html = null; } }
    return map("html", html == null ? "" : html);
  }

  public Map<String, Object> setMapAttribution(AuthUser u, String html) {
    u.require("SUPER_ADMIN");
    String clean = html == null ? "" : html.trim();
    if (clean.length() > 2000) throw ApiException.bad("Keep the attribution under 2000 characters");
    try { putSetting(MAP_ATTRIBUTION, new com.fasterxml.jackson.databind.ObjectMapper().writeValueAsString(clean), u.id()); }
    catch (Exception e) { throw ApiException.bad("Invalid text"); }
    audit.record(new AuditService.Entry("platform.map_attribution_update").actor(u).target("PlatformSetting", MAP_ATTRIBUTION)
        .data("value", clean.isEmpty() ? "reset to default" : clean.length() > 500 ? clean.substring(0, 500) : clean));
    return map("html", clean);
  }

  public Map<String, Object> setZoneMinutes(AuthUser u, int minutes) {
    u.require("SUPER_ADMIN");
    if (minutes < 5 || minutes > 720) throw ApiException.bad("Minutes must be 5-720");
    int prev = zoneMinutes();
    putSetting(ZONE_MINUTES, String.valueOf(minutes), u.id());
    audit.record(new AuditService.Entry("platform.zone_minutes_changed").actor(u).data("from", prev, "to", minutes));
    return map("zoneSessionMinutes", minutes);
  }

  @Transactional
  public Map<String, Object> enterZone(AuthUser u, UUID zoneId, String reason, boolean emergency) {
    u.require("SUPER_ADMIN");
    if (!"AUDITED".equals(mode())) throw ApiException.bad("Zone entry is only used in Audited mode");
    OrgNode zone = nodes.findById(zoneId).filter(z -> "ZONE".equals(z.type)).orElseThrow(() -> ApiException.notFound("Zone not found"));
    String r = reason == null ? null : reason.trim();
    if (!emergency && (r == null || r.length() < 10)) throw ApiException.bad("A reason of at least 10 characters is required");
    Instant now = Instant.now();
    zones.endAll(u.id(), now);
    int minutes = zoneMinutes();
    ZoneAccessSession zs = new ZoneAccessSession();
    zs.id = UUID.randomUUID(); zs.userId = u.id(); zs.zoneNodeId = zone.id; zs.zonePath = zone.path; zs.reason = (r == null || r.isEmpty()) ? null : r;
    zs.emergency = emergency; zs.reviewRequired = emergency; zs.startedAt = now; zs.expiresAt = now.plusSeconds(minutes * 60L);
    zones.save(zs);
    audit.record(new AuditService.Entry(emergency ? "platform.zone_entry_emergency" : "platform.zone_entry").actor(u).target("OrgNode", zone.id)
        .scope(zone.path).reason(zs.reason).flagged(emergency).data("sessionId", zs.id, "expiresAt", zs.expiresAt.toString(), "minutes", minutes));
    List<UUID> admins = users.findByScopeNodeIdAndRoleInAndActiveTrue(zone.id, List.of("ZONE_ADMIN")).stream().map(a -> a.id).toList();
    String title = emergency ? "Emergency Super Admin entry" : "Super Admin entered your zone";
    String body = u.fullName() + " entered " + zone.name + " until " + zs.expiresAt + ". Reason: " + (zs.reason != null ? zs.reason : "to be recorded (emergency)");
    notifier.notify(admins, "zone_entry", title, body, map("sessionId", zs.id), map("title", title, "body", body));
    bus.toUsers("platform.zone_session", List.of(u.id()), map("id", zs.id));
    return withZoneName(zs);
  }

  @Transactional
  public Map<String, Object> exitZone(AuthUser u, UUID id) {
    ZoneAccessSession zs = zones.findById(id).filter(z -> z.userId.equals(u.id())).orElseThrow(() -> ApiException.notFound("Session not found"));
    if (zs.endedAt == null) {
      zs.endedAt = Instant.now();
      zones.save(zs);
      audit.record(new AuditService.Entry("platform.zone_exit").actor(u).target("OrgNode", zs.zoneNodeId).scope(zs.zonePath).data("sessionId", id));
      bus.toUsers("platform.zone_session", List.of(u.id()), null);
    }
    return withZoneName(zs);
  }

  @Transactional
  public Map<String, Object> recordEmergencyReason(AuthUser u, UUID id, String reason) {
    ZoneAccessSession zs = zones.findById(id).filter(z -> z.userId.equals(u.id())).orElseThrow(() -> ApiException.notFound("Session not found"));
    if (!zs.emergency) throw ApiException.bad("Not an emergency entry");
    if (zs.reason != null) throw ApiException.bad("Reason already recorded");
    zs.reason = reason.trim();
    zones.save(zs);
    audit.record(new AuditService.Entry("platform.zone_entry_reason_recorded").actor(u).target("ZoneAccessSession", id).scope(zs.zonePath).reason(zs.reason).flagged(true));
    return withZoneName(zs);
  }

  @Transactional
  public Map<String, Object> review(AuthUser u, UUID id, String note) {
    u.require("AUDITOR");
    ZoneAccessSession zs = zones.findById(id).orElseThrow(() -> ApiException.notFound("Session not found"));
    zs.reviewRequired = false;
    zones.save(zs);
    audit.record(new AuditService.Entry("platform.zone_entry_reviewed").actor(u).target("ZoneAccessSession", id).scope(zs.zonePath).reason(note == null || note.isBlank() ? null : note));
    return withZoneName(zs);
  }

  public List<Map<String, Object>> list() {
    List<Map<String, Object>> out = new ArrayList<>();
    for (ZoneAccessSession zs : zones.findTop200ByOrderByStartedAtDesc()) {
      Map<String, Object> m = withZoneName(zs);
      AppUser who = users.findById(zs.userId).orElse(null);
      m.put("user", who == null ? null : map("fullName", who.fullName, "email", who.email));
      out.add(m);
    }
    return out;
  }
}
