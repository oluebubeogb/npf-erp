package ng.npf.erp.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.persistence.EntityManager;
import ng.npf.erp.common.ApiException;
import ng.npf.erp.common.AuthUser;
import ng.npf.erp.common.Crypto;
import ng.npf.erp.domain.Domain.*;
import ng.npf.erp.infra.EventsBus;
import ng.npf.erp.infra.KafkaPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.Year;
import java.util.*;

import static ng.npf.erp.service.Notifier.map;

@Service
public class IncidentsService {
  public static final List<String> OPEN = List.of("RECEIVED", "UNDER_TRIAGE", "ROUTED", "AWAITING_ACK", "ACKNOWLEDGED", "ASSIGNED", "EN_ROUTE", "ON_SCENE");
  public static final List<String> ALTERNATE = List.of("DUPLICATE", "CANCELLED", "FALSE_REPORT", "UNABLE_TO_RESPOND");
  public static final List<String> TERMINAL = List.of("CLOSED", "DUPLICATE", "CANCELLED", "FALSE_REPORT", "UNABLE_TO_RESPOND");
  /** Manual status moves allowed via POST /incidents/{id}/status (routing, ack and assignment have their own endpoints). */
  static final Map<String, List<String>> NEXT = Map.of("RECEIVED", List.of("UNDER_TRIAGE"), "ASSIGNED", List.of("EN_ROUTE"),
      "EN_ROUTE", List.of("ON_SCENE"), "ON_SCENE", List.of("RESOLVED"), "RESOLVED", List.of("CLOSED"));
  static final List<String> SENIOR_REVIEWERS = List.of("SUPER_ADMIN", "ZONE_ADMIN", "COMMAND_ADMIN", "AREA_ADMIN", "DPO");
  private static final TypeReference<LinkedHashMap<String, Object>> MAP = new TypeReference<>() {};

  private final IncidentRepo incidents; private final StationRepo stations; private final OrgNodeRepo nodes; private final PersonnelRepo personnel;
  private final AssignmentRepo assignments; private final ShiftRepo shifts; private final EntityManager em; private final JdbcTemplate jdbc;
  private final AuditService audit; private final ScopeService scope; private final StationsService stationsSvc; private final EventsBus bus;
  private final KafkaPublisher kafka; private final Notifier notifier; private final ObjectMapper om;

  public IncidentsService(IncidentRepo incidents, StationRepo stations, OrgNodeRepo nodes, PersonnelRepo personnel, AssignmentRepo assignments, ShiftRepo shifts,
                          EntityManager em, JdbcTemplate jdbc, AuditService audit, ScopeService scope, StationsService stationsSvc, EventsBus bus,
                          KafkaPublisher kafka, Notifier notifier, ObjectMapper om) {
    this.incidents = incidents; this.stations = stations; this.nodes = nodes; this.personnel = personnel; this.assignments = assignments; this.shifts = shifts;
    this.em = em; this.jdbc = jdbc; this.audit = audit; this.scope = scope; this.stationsSvc = stationsSvc; this.bus = bus; this.kafka = kafka;
    this.notifier = notifier; this.om = om;
  }

  public Map<String, Object> toMap(Object entity) { return om.convertValue(entity, MAP); }

  private void publish(String change, Incident inc, Map<String, Object> extra) {
    bus.toScope("incident.updated", inc.scopePath, map("incidentId", inc.id, "ref", inc.ref, "status", inc.status, "priority", inc.priority, "change", change));
    Map<String, Object> k = map("type", change, "incidentId", inc.id, "ref", inc.ref, "priority", inc.priority, "status", inc.status, "at", Instant.now().toString());
    if (extra != null) k.putAll(extra);
    kafka.publish(KafkaPublisher.ALERTS, inc.id.toString(), k);
  }

  private boolean hasOwnAssignment(UUID incidentId, UUID userId) {
    Long n = jdbc.queryForObject("SELECT count(*) FROM assignment a JOIN personnel p ON p.id = a.personnel_id WHERE a.incident_id = ? AND p.user_id = ?", Long.class, incidentId, userId);
    return n != null && n > 0;
  }

  public Incident load(AuthUser u, UUID id) {
    Incident inc = incidents.findById(id).orElseThrow(() -> ApiException.notFound("Incident not found"));
    var access = scope.accessFor(u);
    // responders assisting from another station can still work their own assignment
    if (!scope.covers(access, inc.scopePath) && !hasOwnAssignment(id, u.id())) scope.check(access, inc.scopePath);
    return inc;
  }

  public record ListFilter(String priority, String category, UUID station, UUID scopeNode, boolean escalated, boolean acked) {}

  public List<Map<String, Object>> list(AuthUser u, String status, boolean open) {
    return list(u, status, open, new ListFilter(null, null, null, null, false, false));
  }

  public List<Map<String, Object>> list(AuthUser u, String status, boolean open, ListFilter f) {
    var access = scope.accessFor(u);
    scope.operational(access);
    String q = "select i from Incident i where (i.scopePath like :pat or i.id in (select a.incidentId from Assignment a where a.personnelId in (select p.id from Personnel p where p.userId = :uid)))";
    if (status != null) q += " and i.status in :statusList"; else if (open) q += " and i.status in :open";
    if (f.priority() != null && !f.priority().isBlank()) q += " and i.priority in :priorityList";
    if (f.category() != null && !f.category().isBlank()) q += " and lower(i.category) = lower(:category)";
    if (f.station() != null) q += " and i.ownerStationId = :station";
    if (f.escalated()) q += " and i.escalationLevel > 0";
    if (f.acked()) q += " and i.acknowledgedAt is not null and i.routedAt >= :weekAgo";
    String scopePat = null;
    if (f.scopeNode() != null) {
      // Narrow to a command, but only inside what the user may see.
      OrgNode n = nodes.findById(f.scopeNode()).orElse(null);
      scopePat = n == null ? "#none#" : n.path + "%";
      if (!access.all() && n != null && access.paths().stream().noneMatch(p -> n.path.startsWith(p) || p.startsWith(n.path))) scopePat = "#none#";
      q += " and i.scopePath like :scopePat";
    }
    var query = em.createQuery(q + " order by i.createdAt desc", Incident.class).setParameter("pat", scope.likes(access)[0]).setParameter("uid", u.id()).setMaxResults(1000);
    if (status != null) {
      List<String> wanted = Arrays.stream(status.split(",")).map(String::trim).filter(x -> !x.isEmpty()).map(x -> x.toUpperCase(Locale.ROOT)).toList();
      query.setParameter("statusList", wanted.isEmpty() ? List.of("#none#") : wanted);
    } else if (open) query.setParameter("open", OPEN);
    if (f.priority() != null && !f.priority().isBlank()) {
      List<String> pr = Arrays.stream(f.priority().split(",")).map(String::trim).filter(x -> !x.isEmpty()).map(x -> x.toUpperCase(Locale.ROOT)).toList();
      query.setParameter("priorityList", pr.isEmpty() ? List.of("#none#") : pr);
    }
    if (f.category() != null && !f.category().isBlank()) query.setParameter("category", f.category());
    if (f.station() != null) query.setParameter("station", f.station());
    if (f.acked()) query.setParameter("weekAgo", Instant.now().minus(java.time.Duration.ofDays(7)));
    if (scopePat != null) query.setParameter("scopePat", scopePat);
    List<Incident> rows = query.getResultList();
    return decorate(rows, false);
  }

  private List<Map<String, Object>> decorate(List<Incident> rows, boolean full) {
    Set<UUID> stIds = new HashSet<>();
    rows.forEach(i -> { if (i.ownerStationId != null) stIds.add(i.ownerStationId); if (i.suggestedStationId != null) stIds.add(i.suggestedStationId); });
    Map<UUID, Station> sm = new HashMap<>();
    stations.findAllById(stIds).forEach(s -> sm.put(s.id, s));
    List<UUID> ids = rows.stream().map(i -> i.id).toList();
    List<Assignment> as = ids.isEmpty() ? List.of() : em.createQuery("select a from Assignment a where a.incidentId in :ids order by a.assignedAt", Assignment.class).setParameter("ids", ids).getResultList();
    Map<UUID, Personnel> pm = new HashMap<>();
    personnel.findAllById(as.stream().map(a -> a.personnelId).distinct().toList()).forEach(p -> pm.put(p.id, p));
    List<Map<String, Object>> out = new ArrayList<>();
    for (Incident i : rows) {
      Map<String, Object> m = toMap(i);
      Station o = i.ownerStationId == null ? null : sm.get(i.ownerStationId);
      m.put("ownerStation", o == null ? null : full ? map("id", o.id, "name", o.name, "officialCode", o.officialCode, "lat", o.lat, "lng", o.lng) : map("id", o.id, "name", o.name, "officialCode", o.officialCode));
      Station s = i.suggestedStationId == null ? null : sm.get(i.suggestedStationId);
      m.put("suggestedStation", s == null ? null : map("id", s.id, "name", s.name));
      List<Map<String, Object>> al = new ArrayList<>();
      for (Assignment a : as) {
        if (!a.incidentId.equals(i.id)) continue;
        Personnel p = pm.get(a.personnelId);
        if (full) {
          Map<String, Object> am = toMap(a);
          am.put("personnel", p == null ? null : map("id", p.id, "fullName", p.fullName, "rank", p.rank, "forceNumber", p.forceNumber));
          al.add(am);
        } else al.add(map("id", a.id, "status", a.status, "personnel", p == null ? null : map("id", p.id, "fullName", p.fullName, "rank", p.rank)));
      }
      m.put("assignments", al);
      out.add(m);
    }
    return out;
  }

  public Map<String, Object> detail(AuthUser u, UUID id) {
    Incident inc = load(u, id);
    Map<String, Object> m = decorate(List.of(inc), true).get(0);
    List<Map<String, Object>> events = jdbc.queryForList("SELECT id::text AS id, incident_id AS \"incidentId\", type, actor_id AS \"actorId\", data::text AS data, created_at AS \"createdAt\" FROM incident_event WHERE incident_id = ? ORDER BY id", id);
    for (Map<String, Object> e : events) {
      Object d = e.get("data"); e.put("data", d == null ? null : Crypto.parseMap((String) d));
      Object c = e.get("createdAt"); if (c instanceof java.sql.Timestamp t) e.put("createdAt", t.toInstant());
    }
    m.put("events", events);
    return m;
  }

  @Transactional
  public Map<String, Object> create(AuthUser u, String category, String priority, String description, Double lat, Double lng, Boolean locationEstimated, String address, String sourceIn) {
    var access = scope.accessFor(u);
    if (access.anonymisedOnly()) throw ApiException.forbidden("Audited mode: enter a zone with a reason first");
    boolean hasPoint = lat != null && lng != null;
    if (hasPoint) StationsService.checkCoords(lat, lng);
    if (!hasPoint && (address == null || address.isBlank())) throw ApiException.bad("Give a location: map point or address/landmark");
    // Super Admin creates within the zone they entered (or nationally in Direct mode)
    String scopePath = u.scopePath();
    if (u.is("SUPER_ADMIN") && !access.all()) scopePath = access.paths().get(0);
    String source = sourceIn != null ? sourceIn : u.is("OFFICER") ? "OFFICER" : "DISPATCHER";
    Long next = jdbc.queryForObject("SELECT nextval('incident_ref_seq')", Long.class);
    String ref = String.format("NPF-%d-%06d", Year.now().getValue(), next);
    List<Map<String, Object>> candidates = List.of();
    Map<String, Object> top = null;
    if (hasPoint) {
      candidates = stationsSvc.candidates(lat, lng, new String[]{access.all() ? "%" : scopePath + "%"}, 5);
      if (!candidates.isEmpty()) top = candidates.get(0);
    }
    Incident inc = new Incident();
    inc.id = UUID.randomUUID(); inc.ref = ref; inc.source = source; inc.category = category.trim(); inc.priority = priority; inc.description = description.trim();
    inc.lat = hasPoint ? lat : null; inc.lng = hasPoint ? lng : null; inc.locationEstimated = Boolean.TRUE.equals(locationEstimated);
    inc.address = address == null || address.isBlank() ? null : address.trim(); inc.status = "RECEIVED"; inc.scopePath = scopePath; inc.createdById = u.id();
    String reason = top == null ? null : String.join("; ", (List<String>) top.get("reasons"));
    inc.suggestedStationId = top == null ? null : (UUID) top.get("stationId");
    inc.suggestedReason = reason != null ? reason : hasPoint ? "No active station in scope" : "No map point - dispatcher must resolve location";
    incidents.saveAndFlush(inc);
    notifier.event(inc.id, "RECEIVED", u.id(), map("source", source, "priority", priority, "locationEstimated", inc.locationEstimated));
    if (top != null) notifier.event(inc.id, "ROUTING_SUGGESTED", null, map("stationId", inc.suggestedStationId, "reason", reason));
    audit.record(new AuditService.Entry("incident.created").actor(u).target("Incident", inc.id).scope(scopePath).data("ref", ref, "priority", priority, "category", inc.category, "source", source));
    publish("created", inc, null);
    Map<String, Object> m = toMap(inc);
    m.put("candidates", candidates);
    return m;
  }

  public List<Map<String, Object>> suggest(AuthUser u, UUID id) {
    Incident inc = load(u, id);
    if (inc.lat == null || inc.lng == null) return List.of();
    return stationsSvc.candidates(inc.lat, inc.lng, scope.likes(scope.accessFor(u)), 5);
  }

  @Transactional
  public Incident updateLocation(AuthUser u, UUID id, double lat, double lng, boolean estimated, String address) {
    Incident inc = load(u, id);
    if (!List.of("RECEIVED", "UNDER_TRIAGE").contains(inc.status)) throw ApiException.bad("Location can only change before routing");
    StationsService.checkCoords(lat, lng);
    Map<String, Object> from = map("lat", inc.lat, "lng", inc.lng);
    inc.lat = lat; inc.lng = lng; inc.locationEstimated = estimated; if (address != null) inc.address = address; inc.updatedAt = Instant.now();
    incidents.save(inc);
    notifier.event(id, "LOCATION_UPDATED", u.id(), map("from", from, "to", map("lat", lat, "lng", lng), "estimated", estimated));
    audit.record(new AuditService.Entry("incident.location_updated").actor(u).target("Incident", id).scope(inc.scopePath));
    return inc;
  }

  /** Human routing decision. Overriding the system recommendation requires a reason. */
  @Transactional
  public Incident route(AuthUser u, UUID id, UUID stationId, String overrideReason) {
    Incident inc = load(u, id);
    if (!List.of("RECEIVED", "UNDER_TRIAGE", "AWAITING_ACK").contains(inc.status)) throw ApiException.bad("Cannot route an incident that is " + inc.status);
    var access = scope.accessFor(u);
    Station st = stations.findById(stationId).filter(s -> s.active).orElseThrow(() -> ApiException.notFound("Station not found or inactive"));
    OrgNode sn = nodes.findById(st.orgNodeId).orElseThrow();
    scope.check(access, sn.path);
    boolean isOverride = inc.suggestedStationId != null && !inc.suggestedStationId.equals(stationId);
    boolean rerouting = "AWAITING_ACK".equals(inc.status);
    String r = overrideReason == null ? null : overrideReason.trim();
    if ((isOverride || rerouting || inc.suggestedStationId == null) && (r == null || r.length() < 5)) throw ApiException.bad("Give a reason (min 5 chars) when overriding or rerouting");
    String prevScope = inc.scopePath;
    Instant now = Instant.now();
    inc.ownerStationId = st.id; inc.scopePath = sn.path; inc.status = "AWAITING_ACK"; inc.routedAt = now; inc.routedById = u.id();
    inc.overrideReason = r == null || r.isEmpty() ? null : r; inc.escalationLevel = 0; inc.acknowledgedAt = null; inc.acknowledgedById = null; inc.updatedAt = now;
    incidents.saveAndFlush(inc);
    notifier.event(id, rerouting ? "REROUTED" : "ROUTED", u.id(), map("stationId", st.id, "station", st.name, "override", isOverride, "reason", overrideReason, "suggestedStationId", inc.suggestedStationId));
    audit.record(new AuditService.Entry(rerouting ? "incident.rerouted" : "incident.routed").actor(u).target("Incident", id).scope(sn.path).reason(overrideReason)
        .flagged(isOverride).data("ref", inc.ref, "stationId", st.id, "override", isOverride));
    // escalation clock starts at routedAt; the worker polls AWAITING_ACK incidents against DB rules
    List<UUID> recipients = em.createQuery("select u.id from AppUser u where u.active = true and u.role in :roles and u.scopeNodeId in (select n.id from OrgNode n where n.path like :pat)", UUID.class)
        .setParameter("roles", List.of("DPO", "UNIT_HEAD", "OFFICER", "DISPATCHER")).setParameter("pat", sn.path + "%").getResultList();
    String title = inc.priority + " alert " + inc.ref;
    notifier.notify(recipients, "alert", title, inc.category + " routed to " + st.name + ". Acknowledge now.", map("incidentId", id),
        map("title", title, "body", inc.category + " routed to " + st.name, "incidentId", id, "priority", inc.priority));
    // creator's command keeps seeing the update even though the scope moved down
    bus.toScope("incident.updated", prevScope, map("incidentId", id));
    publish(rerouting ? "rerouted" : "routed", inc, map("stationId", st.id));
    return inc;
  }

  @Transactional
  public Incident acknowledge(AuthUser u, UUID id) {
    Incident inc = load(u, id);
    if (!u.is("DPO", "UNIT_HEAD", "DISPATCHER", "OFFICER", "AREA_ADMIN", "COMMAND_ADMIN", "ZONE_ADMIN", "SUPER_ADMIN")) throw ApiException.forbidden("Forbidden resource");
    if (!"AWAITING_ACK".equals(inc.status)) throw ApiException.bad("Cannot acknowledge: incident is " + inc.status);
    Instant now = Instant.now();
    if (incidents.acknowledge(id, u.id(), now) == 0) throw ApiException.bad("Already acknowledged");
    Long secs = inc.routedAt == null ? null : Math.round((now.toEpochMilli() - inc.routedAt.toEpochMilli()) / 1000.0);
    notifier.event(id, "ACKNOWLEDGED", u.id(), map("secondsFromRouting", secs, "escalationLevel", inc.escalationLevel));
    audit.record(new AuditService.Entry("incident.acknowledged").actor(u).target("Incident", id).scope(inc.scopePath).data("secondsFromRouting", secs));
    em.refresh(inc);
    publish("acknowledged", inc, null);
    return inc;
  }

  @Transactional
  public Map<String, Object> assign(AuthUser u, UUID id, List<UUID> personnelIds) {
    Incident inc = load(u, id);
    if (!List.of("ACKNOWLEDGED", "ASSIGNED", "EN_ROUTE", "ON_SCENE").contains(inc.status)) throw ApiException.bad("Acknowledge the incident before assigning");
    if (inc.ownerStationId == null) throw ApiException.bad("Incident has no owner station");
    Station owner = stations.findById(inc.ownerStationId).orElseThrow();
    OrgNode on = nodes.findById(owner.orgNodeId).orElseThrow();
    List<UUID> uniq = personnelIds.stream().distinct().toList();
    List<Personnel> people = personnel.findAllById(uniq);
    if (people.size() != uniq.size()) throw ApiException.notFound("Some personnel not found");
    var access = scope.accessFor(u);
    Instant now = Instant.now();
    List<String> warnings = new ArrayList<>();
    for (Personnel p : people) {
      OrgNode pn = nodes.findById(p.orgNodeId).orElseThrow();
      scope.check(access, pn.path);
      if (!pn.path.startsWith(on.path)) warnings.add(p.fullName + " is from another station (assisting; owner unchanged)");
      if (shifts.countLive(p.id, now) == 0) warnings.add(p.fullName + " is not on the duty roster now");
    }
    for (Personnel p : people) {
      Assignment a = assignments.findByIncidentIdAndPersonnelId(id, p.id).orElse(null);
      if (a == null) { a = new Assignment(); a.id = UUID.randomUUID(); a.incidentId = id; a.personnelId = p.id; }
      a.status = "PENDING"; a.assignedById = u.id(); a.assignedAt = now; a.respondedAt = null;
      assignments.save(a);
    }
    if ("ACKNOWLEDGED".equals(inc.status)) inc.status = "ASSIGNED";
    inc.updatedAt = now;
    incidents.saveAndFlush(inc);
    notifier.event(id, "ASSIGNED", u.id(), map("personnel", people.stream().map(p -> map("id", p.id, "name", p.fullName)).toList(), "warnings", warnings));
    audit.record(new AuditService.Entry("incident.assigned").actor(u).target("Incident", id).scope(inc.scopePath).data("personnelIds", personnelIds, "warnings", warnings));
    List<UUID> userIds = people.stream().map(p -> p.userId).filter(Objects::nonNull).toList();
    notifier.notify(userIds, "assignment", "Assigned: " + inc.ref, inc.priority + " " + inc.category + ". Accept or decline.", map("incidentId", id),
        map("title", "Assigned: " + inc.ref, "incidentId", id, "priority", inc.priority));
    publish("assigned", inc, map("personnelIds", personnelIds));
    return map("incident", inc, "warnings", warnings);
  }

  /** Responder acceptance is separate from delivery and from station acknowledgement. */
  @Transactional
  public Map<String, Object> respond(AuthUser u, UUID id, UUID assignmentId, boolean accept, String reason) {
    Incident inc = load(u, id);
    Assignment a = assignments.findById(assignmentId).filter(x -> x.incidentId.equals(id)).orElseThrow(() -> ApiException.notFound("Assignment not found"));
    Personnel p = personnel.findById(a.personnelId).orElseThrow();
    boolean self = u.id().equals(p.userId);
    if (!self && !u.is("DPO", "UNIT_HEAD", "AREA_ADMIN", "COMMAND_ADMIN", "SUPER_ADMIN")) throw ApiException.forbidden("Only the assigned officer or a supervisor can respond");
    if (!"PENDING".equals(a.status)) throw ApiException.bad("Already " + a.status.toLowerCase());
    if (!accept && (reason == null || reason.trim().length() < 3)) throw ApiException.bad("Give a reason for declining");
    a.status = accept ? "ACCEPTED" : "DECLINED"; a.respondedAt = Instant.now();
    assignments.save(a);
    notifier.event(id, accept ? "ASSIGNMENT_ACCEPTED" : "ASSIGNMENT_DECLINED", u.id(), map("personnelId", a.personnelId, "name", p.fullName, "onBehalf", !self, "reason", reason));
    audit.record(new AuditService.Entry(accept ? "incident.assignment_accepted" : "incident.assignment_declined").actor(u).target("Incident", id).scope(inc.scopePath)
        .reason(reason).data("assignmentId", assignmentId, "onBehalf", !self));
    publish(accept ? "accepted" : "declined", inc, null);
    return map("ok", true);
  }

  @Transactional
  public Incident changeStatus(AuthUser u, UUID id, String to, String reason, String outcomeCode) {
    Incident inc = load(u, id);
    String from = inc.status;
    String r = reason == null ? null : reason.trim();
    Instant now = Instant.now();
    if (TERMINAL.contains(from)) {
      // reopening preserves history; it is an appended event, not an overwrite
      if (!"ACKNOWLEDGED".equals(to) && !"UNDER_TRIAGE".equals(to)) throw ApiException.bad("Closed incidents can only be reopened");
      if (r == null || r.length() < 5) throw ApiException.bad("Reopening needs a reason");
      if (!SENIOR_REVIEWERS.contains(u.role())) throw ApiException.forbidden("Only DPO or command can reopen");
      String target = inc.ownerStationId != null ? "ACKNOWLEDGED" : "UNDER_TRIAGE";
      inc.status = target; inc.closedAt = null; inc.closedById = null; inc.updatedAt = now;
      incidents.saveAndFlush(inc);
      notifier.event(id, "REOPENED", u.id(), map("from", from, "to", target, "reason", r));
      audit.record(new AuditService.Entry("incident.reopened").actor(u).target("Incident", id).scope(inc.scopePath).reason(r).flagged(true));
      publish("reopened", inc, null);
      return inc;
    }
    if (ALTERNATE.contains(to)) {
      if (r == null || r.length() < 5) throw ApiException.bad(to + " needs a reason");
    } else if (!NEXT.getOrDefault(from, List.of()).contains(to)) {
      throw ApiException.bad("Cannot move from " + from + " to " + to);
    }
    if ("CLOSED".equals(to)) {
      if (outcomeCode == null || outcomeCode.isBlank()) throw ApiException.bad("Closure needs an outcome code");
      if (List.of("P1", "P2").contains(inc.priority) && !SENIOR_REVIEWERS.contains(u.role())) throw ApiException.forbidden("P1/P2 closure must be reviewed by the DPO or command");
    }
    if ("EN_ROUTE".equals(to) && assignments.countByIncidentIdAndStatus(id, "ACCEPTED") == 0) throw ApiException.bad("No responder has accepted yet");
    inc.status = to; inc.updatedAt = now;
    if ("CLOSED".equals(to) || ALTERNATE.contains(to)) {
      inc.closedAt = now; inc.closedById = u.id(); inc.outcomeCode = outcomeCode != null && !outcomeCode.isBlank() ? outcomeCode.trim() : to;
    }
    incidents.saveAndFlush(inc);
    notifier.event(id, "STATUS_" + to, u.id(), map("from", from, "to", to, "reason", r, "outcomeCode", outcomeCode));
    audit.record(new AuditService.Entry("incident.status_changed").actor(u).target("Incident", id).scope(inc.scopePath).reason(r).data("from", from, "to", to, "outcomeCode", outcomeCode));
    publish("status_" + to.toLowerCase(), inc, null);
    return inc;
  }

  public Map<String, Object> addNote(AuthUser u, UUID id, String note) {
    Incident inc = load(u, id);
    notifier.event(id, "NOTE", u.id(), map("note", note.trim()));
    audit.record(new AuditService.Entry("incident.note_added").actor(u).target("Incident", id).scope(inc.scopePath));
    publish("note", inc, null);
    return map("ok", true);
  }
}
