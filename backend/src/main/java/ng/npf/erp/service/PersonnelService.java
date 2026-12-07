package ng.npf.erp.service;

import jakarta.persistence.EntityManager;
import ng.npf.erp.common.ApiException;
import ng.npf.erp.common.AuthUser;
import ng.npf.erp.common.Crypto;
import ng.npf.erp.domain.Domain.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.*;

import static ng.npf.erp.service.Notifier.map;

@Service
public class PersonnelService {
  private final PersonnelRepo personnel; private final OrgNodeRepo nodes; private final UserRepo users; private final ShiftRepo shifts;
  private final EntityManager em; private final JdbcTemplate jdbc; private final AuditService audit; private final ScopeService scope; private final Crypto crypto;

  public PersonnelService(PersonnelRepo personnel, OrgNodeRepo nodes, UserRepo users, ShiftRepo shifts, EntityManager em, JdbcTemplate jdbc,
                          AuditService audit, ScopeService scope, Crypto crypto) {
    this.personnel = personnel; this.nodes = nodes; this.users = users; this.shifts = shifts; this.em = em; this.jdbc = jdbc;
    this.audit = audit; this.scope = scope; this.crypto = crypto;
  }

  public record Loaded(Personnel p, OrgNode node) {}

  private Loaded loadScoped(AuthUser u, UUID id) {
    Personnel p = personnel.findById(id).orElseThrow(() -> ApiException.notFound("Personnel not found"));
    OrgNode n = nodes.findById(p.orgNodeId).orElseThrow();
    scope.check(scope.accessFor(u), n.path);
    return new Loaded(p, n);
  }

  public static Map<String, Object> safe(Personnel p) {
    return map("id", p.id, "forceNumber", p.forceNumber, "fullName", p.fullName, "rank", p.rank, "orgNodeId", p.orgNodeId, "userId", p.userId,
        "postingRef", p.postingRef, "operationalPhone", p.operationalPhone, "lastLocationAt", p.lastLocationAt, "status", p.status,
        "createdAt", p.createdAt, "updatedAt", p.updatedAt, "hasNextOfKin", p.nextOfKinEnc != null, "hasLocation", p.lastLocationEnc != null);
  }

  /** Lists never expose next-of-kin or location: only whether they are on file. */
  public List<Map<String, Object>> list(AuthUser u, UUID nodeId) {
    var access = scope.accessFor(u);
    scope.operational(access);
    String pattern = scope.likes(access)[0];
    if (nodeId != null) {
      OrgNode node = nodes.findById(nodeId).orElseThrow(() -> ApiException.notFound("Node not found"));
      scope.check(access, node.path);
      pattern = node.path + "%";
    }
    List<Personnel> rows = em.createQuery("select p from Personnel p where p.status <> 'INACTIVE' and p.orgNodeId in (select n.id from OrgNode n where n.path like :pat) order by p.fullName", Personnel.class)
        .setParameter("pat", pattern).setMaxResults(1000).getResultList();
    Map<UUID, OrgNode> nodeMap = new HashMap<>();
    nodes.findAllById(rows.stream().map(p -> p.orgNodeId).distinct().toList()).forEach(n -> nodeMap.put(n.id, n));
    Map<UUID, AppUser> userMap = new HashMap<>();
    users.findAllById(rows.stream().map(p -> p.userId).filter(Objects::nonNull).distinct().toList()).forEach(a -> userMap.put(a.id, a));
    Map<UUID, Shift> live = new HashMap<>();
    if (!rows.isEmpty()) {
      em.createQuery("select s from Shift s where s.startsAt <= :now and s.endsAt > :now and s.personnelId in :ids", Shift.class)
          .setParameter("now", Instant.now()).setParameter("ids", rows.stream().map(p -> p.id).toList()).getResultList()
          .forEach(s -> live.putIfAbsent(s.personnelId, s));
    }
    List<Map<String, Object>> out = new ArrayList<>();
    for (Personnel p : rows) {
      Map<String, Object> m = safe(p);
      OrgNode n = nodeMap.get(p.orgNodeId);
      m.put("orgNode", n == null ? null : map("id", n.id, "name", n.name, "type", n.type));
      AppUser a = p.userId == null ? null : userMap.get(p.userId);
      m.put("user", a == null ? null : map("id", a.id, "email", a.email, "role", a.role));
      Shift s = live.get(p.id);
      m.put("onDuty", s != null);
      m.put("currentShift", s == null ? null : map("id", s.id, "role", s.role, "endsAt", s.endsAt));
      out.add(m);
    }
    return out;
  }

  public Map<String, Object> create(AuthUser u, String forceNumber, String fullName, String rank, UUID orgNodeId, String postingRef, String phone, List<Map<String, Object>> nok) {
    OrgNode node = nodes.findById(orgNodeId).orElseThrow(() -> ApiException.notFound("Station/unit not found"));
    scope.check(scope.accessFor(u), node.path);
    if (!List.of("DIVISION", "POST", "UNIT", "SPECIAL_FORMATION").contains(node.type)) throw ApiException.bad("Personnel are posted to a station, post or unit");
    String fn = forceNumber.trim().toUpperCase();
    if (personnel.findByForceNumber(fn).isPresent()) throw ApiException.conflict("Force number already registered. Transfer the existing record instead of creating a second one.");
    Personnel p = new Personnel();
    p.id = UUID.randomUUID(); p.forceNumber = fn; p.fullName = fullName.trim(); p.rank = rank.trim(); p.orgNodeId = node.id; p.postingRef = postingRef;
    p.operationalPhone = phone; p.nextOfKinEnc = nok != null && !nok.isEmpty() ? crypto.encryptJson(nok) : null;
    personnel.save(p);
    audit.record(new AuditService.Entry("personnel.created").actor(u).target("Personnel", p.id).scope(node.path).data("forceNumber", fn, "rank", p.rank, "postingRef", postingRef));
    return safe(p);
  }

  @Transactional
  public Map<String, Object> transfer(AuthUser u, UUID id, UUID toNodeId, String postingRef) {
    Loaded l = loadScoped(u, id);
    OrgNode to = nodes.findById(toNodeId).orElseThrow(() -> ApiException.notFound("Destination not found"));
    scope.check(scope.accessFor(u), to.path);
    UUID from = l.p().orgNodeId;
    l.p().orgNodeId = to.id; l.p().postingRef = postingRef; l.p().updatedAt = Instant.now();
    personnel.save(l.p());
    if (l.p().userId != null) users.findById(l.p().userId).ifPresent(a -> { a.scopeNodeId = to.id; a.updatedAt = Instant.now(); users.save(a); });
    audit.record(new AuditService.Entry("personnel.transferred").actor(u).target("Personnel", id).scope(to.path).data("from", from, "to", to.id, "postingRef", postingRef));
    return map("id", id, "orgNodeId", to.id);
  }

  public Map<String, Object> setNextOfKin(AuthUser u, UUID id, List<Map<String, Object>> nok) {
    Loaded l = loadScoped(u, id);
    l.p().nextOfKinEnc = nok.isEmpty() ? null : crypto.encryptJson(nok); l.p().updatedAt = Instant.now();
    personnel.save(l.p());
    audit.record(new AuditService.Entry("personnel.next_of_kin_updated").actor(u).target("Personnel", id).scope(l.node().path).data("count", nok.size()));
    return map("ok", true);
  }

  /** Welfare contacts: decrypted only on explicit request, with a reason, and audited. */
  public Map<String, Object> readNextOfKin(AuthUser u, UUID id, String reason) {
    if (u.is("AUDITOR", "DISPATCHER", "OFFICER")) throw ApiException.forbidden("Not authorised for welfare contacts");
    if (reason == null || reason.trim().length() < 5) throw ApiException.bad("A reason is required");
    Loaded l = loadScoped(u, id);
    audit.record(new AuditService.Entry("personnel.next_of_kin_viewed").actor(u).target("Personnel", id).scope(l.node().path).reason(reason));
    return map("nextOfKin", l.p().nextOfKinEnc != null ? crypto.decryptJson(l.p().nextOfKinEnc, List.class) : List.of());
  }

  /** Officer reports own location - accepted only while on duty or assigned to an open incident. */
  public Map<String, Object> reportOwnLocation(AuthUser u, double lat, double lng, Double accuracy) {
    StationsService.checkCoords(lat, lng);
    Personnel p = personnel.findByUserId(u.id()).orElseThrow(() -> ApiException.notFound("No personnel record linked to this account"));
    Instant now = Instant.now();
    long onDuty = shifts.countLive(p.id, now);
    Long onIncident = jdbc.queryForObject("SELECT count(*) FROM assignment a JOIN incident i ON i.id = a.incident_id WHERE a.personnel_id = ? AND a.status = 'ACCEPTED' AND i.status IN ('ASSIGNED','EN_ROUTE','ON_SCENE')", Long.class, p.id);
    if (onDuty == 0 && onIncident == 0) throw ApiException.forbidden("Location is only shared while on duty or on an incident");
    p.lastLocationEnc = crypto.encryptJson(map("lat", lat, "lng", lng, "accuracy", accuracy)); p.lastLocationAt = now;
    personnel.save(p);
    return map("ok", true, "at", now);
  }

  public Map<String, Object> readLocation(AuthUser u, UUID id) {
    if (!u.is("SUPER_ADMIN", "ZONE_ADMIN", "COMMAND_ADMIN", "AREA_ADMIN", "DPO", "UNIT_HEAD", "DISPATCHER")) throw ApiException.forbidden("Not authorised");
    Loaded l = loadScoped(u, id);
    audit.record(new AuditService.Entry("personnel.location_viewed").actor(u).target("Personnel", id).scope(l.node().path));
    return map("location", l.p().lastLocationEnc != null ? crypto.decryptJson(l.p().lastLocationEnc, Map.class) : null, "at", l.p().lastLocationAt);
  }
}
