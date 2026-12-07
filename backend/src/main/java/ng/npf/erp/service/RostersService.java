package ng.npf.erp.service;

import jakarta.persistence.EntityManager;
import ng.npf.erp.common.ApiException;
import ng.npf.erp.common.AuthUser;
import ng.npf.erp.domain.Domain.*;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.*;

import static ng.npf.erp.service.Notifier.map;

@Service
public class RostersService {
  private final ShiftRepo shifts; private final OrgNodeRepo nodes; private final PersonnelRepo personnel; private final EntityManager em;
  private final AuditService audit; private final ScopeService scope;
  public RostersService(ShiftRepo shifts, OrgNodeRepo nodes, PersonnelRepo personnel, EntityManager em, AuditService audit, ScopeService scope) {
    this.shifts = shifts; this.nodes = nodes; this.personnel = personnel; this.em = em; this.audit = audit; this.scope = scope;
  }

  public static Map<String, Object> shape(Shift s) {
    return map("id", s.id, "orgNodeId", s.orgNodeId, "personnelId", s.personnelId, "role", s.role, "startsAt", s.startsAt, "endsAt", s.endsAt,
        "createdById", s.createdById, "createdAt", s.createdAt);
  }

  public List<Map<String, Object>> list(AuthUser u, UUID nodeId, Instant from, Instant to) {
    var access = scope.accessFor(u);
    scope.operational(access);
    if (from == null) from = Instant.now().minusSeconds(12 * 3600);
    if (to == null) to = Instant.now().plusSeconds(48 * 3600);
    String pattern = scope.likes(access)[0];
    if (nodeId != null) {
      OrgNode node = nodes.findById(nodeId).orElseThrow(() -> ApiException.notFound("Node not found"));
      scope.check(access, node.path);
      pattern = node.path + "%";
    }
    List<Shift> rows = em.createQuery("select s from Shift s where s.orgNodeId in (select n.id from OrgNode n where n.path like :pat) and s.startsAt < :to and s.endsAt > :from order by s.startsAt", Shift.class)
        .setParameter("pat", pattern).setParameter("from", from).setParameter("to", to).setMaxResults(2000).getResultList();
    Map<UUID, Personnel> pm = new HashMap<>();
    personnel.findAllById(rows.stream().map(s -> s.personnelId).distinct().toList()).forEach(p -> pm.put(p.id, p));
    Map<UUID, OrgNode> nm = new HashMap<>();
    nodes.findAllById(rows.stream().map(s -> s.orgNodeId).distinct().toList()).forEach(n -> nm.put(n.id, n));
    List<Map<String, Object>> out = new ArrayList<>();
    for (Shift s : rows) {
      Map<String, Object> m = shape(s);
      Personnel p = pm.get(s.personnelId);
      m.put("personnel", p == null ? null : map("id", p.id, "fullName", p.fullName, "rank", p.rank, "forceNumber", p.forceNumber));
      OrgNode n = nm.get(s.orgNodeId);
      m.put("orgNode", n == null ? null : map("id", n.id, "name", n.name));
      out.add(m);
    }
    return out;
  }

  public Map<String, Object> create(AuthUser u, UUID orgNodeId, UUID personnelId, String role, Instant startsAt, Instant endsAt) {
    var access = scope.accessFor(u);
    OrgNode node = nodes.findById(orgNodeId).orElseThrow(() -> ApiException.notFound("Station/unit not found"));
    scope.check(access, node.path);
    Personnel p = personnel.findById(personnelId).orElseThrow(() -> ApiException.notFound("Personnel not found"));
    OrgNode pn = nodes.findById(p.orgNodeId).orElseThrow();
    scope.check(access, pn.path);
    if (!pn.path.startsWith(node.path) && !node.path.startsWith(pn.path)) throw ApiException.bad("Officer is not posted to this station or unit");
    if (!endsAt.isAfter(startsAt)) throw ApiException.bad("Shift must end after it starts");
    if (endsAt.toEpochMilli() - startsAt.toEpochMilli() > 24 * 3600_000L) throw ApiException.bad("Shifts are limited to 24 hours");
    if (shifts.overlaps(p.id, startsAt, endsAt)) throw ApiException.bad("Overlaps an existing shift for this officer");
    Shift s = new Shift();
    s.id = UUID.randomUUID(); s.orgNodeId = node.id; s.personnelId = p.id; s.role = role; s.startsAt = startsAt; s.endsAt = endsAt; s.createdById = u.id();
    shifts.save(s);
    audit.record(new AuditService.Entry("roster.shift_created").actor(u).target("Shift", s.id).scope(node.path)
        .data("personnelId", p.id, "role", role, "startsAt", startsAt.toString(), "endsAt", endsAt.toString()));
    return shape(s);
  }

  public Map<String, Object> end(AuthUser u, UUID id) {
    Shift s = shifts.findById(id).orElseThrow(() -> ApiException.notFound("Shift not found"));
    OrgNode n = nodes.findById(s.orgNodeId).orElseThrow();
    scope.check(scope.accessFor(u), n.path);
    Instant now = Instant.now();
    if (!s.endsAt.isAfter(now)) return shape(s);
    Instant original = s.endsAt;
    s.endsAt = s.startsAt.isAfter(now) ? s.startsAt : now;
    shifts.save(s);
    audit.record(new AuditService.Entry("roster.shift_ended").actor(u).target("Shift", id).scope(n.path).data("originalEnd", original.toString()));
    return shape(s);
  }
}
