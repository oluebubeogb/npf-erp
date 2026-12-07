package ng.npf.erp.service;

import ng.npf.erp.common.AuthUser;
import ng.npf.erp.common.Crypto;
import ng.npf.erp.infra.KafkaPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.*;

/**
 * Append-only, hash-chained audit trail. Each row stores the previous row's hash, so out-of-band
 * tampering breaks the chain (GET /audit/verify). UPDATE/DELETE/TRUNCATE are blocked by DB triggers
 * and there is no update/delete path in the API.
 */
@Service
public class AuditService {
  private final JdbcTemplate jdbc;
  private final KafkaPublisher kafka;
  public AuditService(JdbcTemplate jdbc, KafkaPublisher kafka) { this.jdbc = jdbc; this.kafka = kafka; }

  public static final class Entry {
    public String action; public AuthUser actor; public UUID actorId; public String actorRole; public String targetType; public String targetId;
    public String scopePath; public String reason; public boolean flagged; public Map<String, Object> data; public String ip; public String deviceId;
    public Entry(String action) { this.action = action; }
    public Entry actor(AuthUser u) { actor = u; return this; }
    public Entry actor(UUID id, String role) { actorId = id; actorRole = role; return this; }
    public Entry target(String type, Object id) { targetType = type; targetId = id == null ? null : id.toString(); return this; }
    public Entry scope(String p) { scopePath = p; return this; }
    public Entry reason(String r) { reason = r; return this; }
    public Entry flagged(boolean f) { flagged = f; return this; }
    public Entry data(Object... kv) { data = new LinkedHashMap<>(); for (int i = 0; i + 1 < kv.length; i += 2) data.put((String) kv[i], kv[i + 1]); return this; }
    public Entry dataMap(Map<String, Object> m) { data = m; return this; }
    public Entry client(String ip, String deviceId) { this.ip = ip; this.deviceId = deviceId; return this; }
  }

  public static String canonical(Instant at, String actorId, String actorRole, String action, String targetType, String targetId, String scopePath,
                                 String reason, String ip, String deviceId, boolean flagged, Object data, String prevHash) {
    return Crypto.json(Arrays.asList(DateTimeFormatter.ISO_INSTANT.format(at), actorId, actorRole, action, targetType, targetId, scopePath,
        reason, ip, deviceId, flagged, data, prevHash));
  }

  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public void record(Entry e) {
    jdbc.execute("SELECT pg_advisory_xact_lock(424242)");
    List<String> last = jdbc.queryForList("SELECT hash FROM audit_event ORDER BY id DESC LIMIT 1", String.class);
    String prev = last.isEmpty() ? null : last.get(0);
    Instant at = Instant.now().truncatedTo(ChronoUnit.MILLIS);
    String actorId = e.actor != null ? e.actor.id().toString() : e.actorId != null ? e.actorId.toString() : null;
    String actorRole = e.actor != null ? e.actor.role() : e.actorRole;
    String ip = e.ip != null ? e.ip : e.actor != null ? e.actor.ip() : null;
    String dev = e.deviceId != null ? e.deviceId : e.actor != null ? e.actor.deviceId() : null;
    Object data = Crypto.normalise(e.data);
    String hash = Crypto.sha256(canonical(at, actorId, actorRole, e.action, e.targetType, e.targetId, e.scopePath, e.reason, ip, dev, e.flagged, data, prev));
    jdbc.update("INSERT INTO audit_event(at, actor_id, actor_role, action, target_type, target_id, scope_path, reason, ip, device_id, flagged, data, prev_hash, hash) " +
            "VALUES (?, ?::uuid, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?, ?)",
        Timestamp.from(at), actorId, actorRole, e.action, e.targetType, e.targetId, e.scopePath, e.reason, ip, dev, e.flagged,
        data == null ? null : Crypto.json(data), prev, hash);
    Map<String, Object> evt = new LinkedHashMap<>();
    evt.put("at", at.toString()); evt.put("action", e.action); evt.put("actorId", actorId); evt.put("targetType", e.targetType);
    evt.put("targetId", e.targetId); evt.put("scopePath", e.scopePath); evt.put("flagged", e.flagged); evt.put("hash", hash);
    kafka.publish(KafkaPublisher.AUDIT, e.action, evt);
  }

  public Map<String, Object> verify() {
    List<Map<String, Object>> rows = jdbc.queryForList("SELECT id, at, actor_id::text AS actor_id, actor_role, action, target_type, target_id, scope_path, reason, ip, device_id, flagged, data::text AS data, prev_hash, hash FROM audit_event ORDER BY id");
    String prev = null;
    for (Map<String, Object> r : rows) {
      Instant at = ((Timestamp) r.get("at")).toInstant();
      Object data = r.get("data") == null ? null : Crypto.normalise(Crypto.parseMap((String) r.get("data")));
      String expected = Crypto.sha256(canonical(at, (String) r.get("actor_id"), (String) r.get("actor_role"), (String) r.get("action"), (String) r.get("target_type"),
          (String) r.get("target_id"), (String) r.get("scope_path"), (String) r.get("reason"), (String) r.get("ip"), (String) r.get("device_id"),
          (Boolean) r.get("flagged"), data, prev));
      if (!Objects.equals(r.get("prev_hash"), prev) || !expected.equals(r.get("hash"))) {
        return Map.of("ok", false, "checked", rows.size(), "brokenAt", String.valueOf(r.get("id")));
      }
      prev = (String) r.get("hash");
    }
    return Map.of("ok", true, "checked", rows.size());
  }
}
