package ng.npf.erp.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.Year;
import java.util.*;

/**
 * Pilot incidents and alerts, created once when SEED_PILOT_DATA=true. Rows are looked up by the pilot
 * station codes, account emails and force numbers, so nothing depends on generated ids. Timeline events are
 * inserted (append-only tables are never updated). Idempotent through the platform setting
 * "pilotIncidentsSeeded": running again, or on a database that already has them, does nothing.
 *
 * Escalation: open unacknowledged alerts are recent (routed a few seconds ago) or already carry the highest
 * escalation level their priority has, so the worker does not fire a burst of escalations on boot.
 */
@Component
public class PilotIncidentSeed {
  private static final Logger log = LoggerFactory.getLogger("Seed");
  private static final String FLAG = "pilotIncidentsSeeded";
  private final JdbcTemplate jdbc;

  public PilotIncidentSeed(JdbcTemplate jdbc) { this.jdbc = jdbc; }

  /** station code, category, priority, description, address, dLat, dLng, final status, days ago, outcome, officer force no (or null), note */
  private record Row(String station, String category, String priority, String description, String address, double dLat, double dLng,
                     String status, double daysAgo, String outcome, String officer, String note) {}

  private static final List<Row> ROWS = List.of(
    new Row("FCT-GARKI-DIV", "Armed robbery", "P1", "Caller reports three armed men robbing a bureau de change. Staff locked inside.", "Garki Model Market, Abuja", 0.0021, -0.0014, "CLOSED", 13.2, "ARREST_MADE", "AP 431207", "Two suspects arrested, one firearm recovered."),
    new Row("FCT-WUSE-DIV", "Road traffic incident", "P3", "Two cars collided at the junction. No serious injuries, traffic building up.", "Aminu Kano Crescent junction, Wuse 2, Abuja", -0.0012, 0.0025, "CLOSED", 12.6, "CLEARED", null, null),
    new Row("LAG-IKEJA-DIV", "Domestic violence", "P2", "Neighbour reports loud shouting and a woman calling for help in a flat.", "Allen Avenue, Ikeja, Lagos", 0.0018, 0.0011, "CLOSED", 11.9, "MEDIATED", "AP 440912", "Parties counselled at the station."),
    new Row("FCT-ASOKORO-DIV", "Burglary", "P3", "House owner found the back door forced and electronics missing on return.", "Yakubu Gowon Crescent, Asokoro, Abuja", -0.0009, 0.0016, "CLOSED", 11.1, "UNDER_INVESTIGATION", null, null),
    new Row("LAG-LIONBLD-DIV", "Public disturbance", "P4", "Group of youths blocking the road after a street argument. No weapons seen.", "Obalende Road, Lagos Island", 0.0015, -0.0008, "CLOSED", 10.4, "DISPERSED", null, null),
    new Row("FCT-WUSEMKT-PP", "Assault", "P2", "Trader assaulted by two men over a stall dispute. Victim has minor injuries.", "Wuse Market, Zone 5, Abuja", 0.0006, 0.0009, "CLOSED", 9.8, "SUSPECT_CHARGED", "AP 467725", null),
    new Row("LAG-ALAUSA-DIV", "Missing person", "P3", "Family reports a 14-year-old did not return from school. Last seen in school uniform.", "Alausa Secretariat Road, Ikeja, Lagos", -0.0011, -0.0013, "CLOSED", 9.1, "FOUND_SAFE", null, "Found at a relative's home the same evening."),
    new Row("FCT-MAITAMA-DIV", "Fire (assist)", "P2", "Smoke from a generator house behind a plaza. Fire service requested.", "Gana Street, Maitama, Abuja", 0.0014, 0.0007, "CLOSED", 8.3, "FIRE_OUT", null, null),
    new Row("FCT-GARKI-DIV", "Kidnapping report", "P1", "Family reports their son was taken by unknown men in a black SUV on his way home.", "Area 1, Garki, Abuja", -0.0023, 0.0019, "RESOLVED", 7.6, "VICTIM_RELEASED", "AP 452318", "Victim released unharmed; investigation continues."),
    new Row("LAG-OREGUN-DIV", "Armed robbery", "P1", "Armed men attacked a filling station attendant and fled on motorcycles.", "Kudirat Abiola Way, Oregun, Lagos", 0.0008, -0.0017, "RESOLVED", 6.9, "SUSPECTS_AT_LARGE", null, null),
    new Row("FCT-UTAKO-DIV", "Road traffic incident", "P3", "Commercial bus hit a pedestrian near the motor park. Victim taken to hospital.", "Utako Motor Park, Abuja", -0.0007, 0.0012, "CLOSED", 6.2, "REFERRED_TO_HOSPITAL", null, null),
    new Row("FCT-AREA11-PP", "Theft", "P4", "Phone snatched from a pedestrian by a man on a motorcycle.", "Area 11, Garki, Abuja", 0.0005, -0.0006, "CLOSED", 5.5, "REPORT_FILED", null, null),
    new Row("LAG-EBUTEERO-DIV", "Public disturbance", "P3", "Fight between traders at the market. Crowd gathering.", "Ebute Ero Market, Lagos Island", 0.0012, 0.0010, "CLOSED", 4.8, "DISPERSED", null, null),
    new Row("FCT-WUSE-DIV", "Domestic violence", "P2", "Woman reports her partner threatened her with a bottle. Children in the house.", "Zone 3, Wuse, Abuja", 0.0017, -0.0021, "RESOLVED", 4.1, "PROTECTION_ARRANGED", "AP 449930", null),
    new Row("LAG-IKEJA-DIV", "Assault", "P3", "Security guard assaulted at an estate gate by a visitor refused entry.", "Opebi Road, Ikeja, Lagos", -0.0016, 0.0008, "RESOLVED", 3.3, "SUSPECT_INVITED", "AP 471156", null),
    new Row("FCT-ASOKORO-DIV", "Suspicious activity", "P3", "Resident reports an unknown vehicle parked with occupants watching houses for over an hour.", "Nelson Mandela Street, Asokoro, Abuja", 0.0009, 0.0014, "FALSE_REPORT", 2.6, null, null, "Vehicle belonged to a delivery driver."),
    new Row("FCT-GARKI-DIV", "Road traffic incident", "P2", "Motorcycle crash on the expressway. Rider unconscious.", "Ahmadu Bello Way, Garki, Abuja", -0.0013, -0.0009, "ON_SCENE", 0.09, null, "AP 458801", "Officers on scene, ambulance requested."),
    new Row("LAG-LIONBLD-DIV", "Theft", "P4", "Pickpocketing reported at the bus stop during rush hour.", "CMS Bus Stop, Lagos Island", 0.0007, 0.0015, "EN_ROUTE", 0.05, null, null, null),
    new Row("FCT-WUSE-DIV", "Armed robbery", "P1", "Caller says armed men are robbing shoppers at a supermarket car park.", "Adetokunbo Ademola Crescent, Wuse 2, Abuja", 0.0011, 0.0018, "ASSIGNED", 0.03, null, "AP 467725", null),
    new Row("FCT-MAITAMA-DIV", "Missing person", "P3", "Elderly man with memory problems left home this morning and has not returned.", "Maitama District, Abuja", -0.0008, 0.0006, "ACKNOWLEDGED", 0.02, null, null, null),
    new Row("FCT-GARKI-DIV", "Kidnapping report", "P1", "Caller reports a woman being forced into a car near the junction.", "Garki Area 11 junction, Abuja", 0.0019, -0.0011, "AWAITING_ACK", 0.0004, null, null, null),
    new Row("LAG-IKEJA-DIV", "Burglary", "P3", "Security guard reports a break-in at a warehouse overnight.", "Oregun Road, Ikeja, Lagos", -0.0010, 0.0013, "RECEIVED", 0.004, null, null, null)
  );

  @Transactional
  public void seed(String emailDomain) {
    Integer done = jdbc.queryForObject("SELECT count(*) FROM platform_setting WHERE key = ?", Integer.class, FLAG);
    if (done != null && done > 0) return;
    Instant now = Instant.now();
    int created = 0;
    for (Row r : ROWS) {
      List<Map<String, Object>> st = jdbc.queryForList(
          "SELECT s.id AS station_id, n.path, s.lat, s.lng FROM station s JOIN org_node n ON n.id = s.org_node_id WHERE s.official_code = ?", r.station());
      if (st.isEmpty()) { log.warn("Pilot incidents: station {} not found, skipping one record", r.station()); continue; }
      UUID stationId = (UUID) st.get(0).get("station_id");
      String path = (String) st.get(0).get("path");
      double lat = ((Number) st.get(0).get("lat")).doubleValue() + r.dLat();
      double lng = ((Number) st.get(0).get("lng")).doubleValue() + r.dLng();
      UUID dispatcher = userForStation(path, "DISPATCHER", emailDomain);
      UUID dpo = userForStation(path, "DPO", emailDomain);
      if (dispatcher == null) dispatcher = dpo;
      if (dispatcher == null) { log.warn("Pilot incidents: no pilot dispatcher/DPO for {}, skipping", r.station()); continue; }

      Instant createdAt = now.minus(Duration.ofMinutes((long) (r.daysAgo() * 1440)));
      boolean routed = !List.of("RECEIVED", "UNDER_TRIAGE").contains(r.status());
      boolean acked = routed && !"AWAITING_ACK".equals(r.status());
      boolean terminal = List.of("CLOSED", "FALSE_REPORT", "DUPLICATE", "CANCELLED", "UNABLE_TO_RESPOND").contains(r.status());
      Instant routedAt = routed ? createdAt.plusSeconds(90) : null;
      Instant ackAt = acked ? routedAt.plusSeconds(40 + (created * 37) % 200) : null;
      Instant closedAt = terminal ? (ackAt != null ? ackAt : createdAt).plus(Duration.ofMinutes(50 + (created * 23) % 180)) : null;

      // Old unacknowledged alerts: mark as fully escalated for their priority.
      int escLevel = 0;
      if ("AWAITING_ACK".equals(r.status()) && routedAt.isBefore(now.minus(Duration.ofMinutes(15)))) {
        Integer max = jdbc.queryForObject("SELECT coalesce(max(level), 0) FROM escalation_rule WHERE priority = ? AND active", Integer.class, r.priority());
        escLevel = max == null ? 0 : max;
      }

      UUID id = UUID.randomUUID();
      Long next = jdbc.queryForObject("SELECT nextval('incident_ref_seq')", Long.class);
      String ref = String.format("NPF-%d-%06d", Year.now().getValue(), next);
      jdbc.update("INSERT INTO incident(id, ref, source, category, priority, description, lat, lng, location_estimated, address, status, scope_path, " +
              "suggested_station_id, suggested_reason, owner_station_id, routed_at, routed_by_id, acknowledged_at, acknowledged_by_id, escalation_level, " +
              "outcome_code, closed_at, closed_by_id, created_by_id, created_at, updated_at) " +
              "VALUES (?, ?, 'DISPATCHER', ?, ?, ?, ?, ?, false, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
          id, ref, r.category(), r.priority(), r.description(), lat, lng, r.address(), r.status(), path,
          routed ? stationId : null, routed ? "Nearest station whose area covers the location" : null, routed ? stationId : null,
          ts(routedAt), routed ? dispatcher : null, ts(ackAt), acked ? (dpo != null ? dpo : dispatcher) : null, escLevel,
          r.outcome(), ts(closedAt), terminal ? (dpo != null ? dpo : dispatcher) : null, dispatcher, ts(createdAt), ts(closedAt != null ? closedAt : ackAt != null ? ackAt : createdAt));

      event(id, "RECEIVED", dispatcher, createdAt, "{\"source\":\"DISPATCHER\",\"priority\":\"" + r.priority() + "\"}");
      if (routed) event(id, "ROUTED", dispatcher, routedAt, "{\"station\":\"" + stationName(stationId) + "\"}");
      if (acked) event(id, "ACKNOWLEDGED", dpo != null ? dpo : dispatcher, ackAt, null);

      if (r.officer() != null) {
        List<UUID> p = jdbc.queryForList("SELECT id FROM personnel WHERE force_number = ?", UUID.class, r.officer());
        if (!p.isEmpty()) {
          Instant assignedAt = (ackAt != null ? ackAt : createdAt).plusSeconds(120);
          boolean accepted = !List.of("ASSIGNED").contains(r.status());
          jdbc.update("INSERT INTO assignment(id, incident_id, personnel_id, status, assigned_by_id, assigned_at, responded_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
              UUID.randomUUID(), id, p.get(0), accepted ? "ACCEPTED" : "PENDING", dpo != null ? dpo : dispatcher, ts(assignedAt), accepted ? ts(assignedAt.plusSeconds(60)) : null);
          event(id, "ASSIGNED", dpo != null ? dpo : dispatcher, assignedAt, null);
          if (accepted) event(id, "ASSIGNMENT_ACCEPTED", null, assignedAt.plusSeconds(60), null);
          Instant t0 = assignedAt.plusSeconds(60);
          if (List.of("EN_ROUTE", "ON_SCENE").contains(r.status())) event(id, "STATUS_EN_ROUTE", null, t0.plusSeconds(180), null);
          if ("ON_SCENE".equals(r.status())) event(id, "STATUS_ON_SCENE", null, t0.plusSeconds(600), null);
        }
      }
      if (r.note() != null) event(id, "NOTE", dpo != null ? dpo : dispatcher, (ackAt != null ? ackAt : createdAt).plusSeconds(600), json("note", r.note()));
      if (List.of("RESOLVED").contains(r.status()) || terminal) {
        Instant t = closedAt != null ? closedAt : (ackAt != null ? ackAt : createdAt).plus(Duration.ofMinutes(70));
        if (!"FALSE_REPORT".equals(r.status())) event(id, "STATUS_RESOLVED", dpo != null ? dpo : dispatcher, t.minusSeconds(300), null);
        if (terminal) event(id, "STATUS_" + r.status(), dpo != null ? dpo : dispatcher, t,
            r.outcome() != null ? json("outcomeCode", r.outcome()) : json("reason", "Confirmed not a police matter"));
      }

      // In-app alerts for the owning station's users: recent open ones unread, older ones read.
      if (routed) {
        List<UUID> recipients = jdbc.queryForList(
            "SELECT u.id FROM app_user u JOIN org_node n ON n.id = u.scope_node_id WHERE u.active AND n.path LIKE ? AND u.role IN ('DPO','UNIT_HEAD','OFFICER')", UUID.class, path + "%");
        boolean unread = "AWAITING_ACK".equals(r.status()) || createdAt.isAfter(now.minus(Duration.ofHours(6)));
        for (UUID uid : recipients) {
          jdbc.update("INSERT INTO notification(id, user_id, type, title, body, data, read_at, created_at) VALUES (?, ?, 'alert', ?, ?, ?::jsonb, ?, ?)",
              UUID.randomUUID(), uid, r.priority() + " alert " + ref, r.category() + " routed to " + stationName(stationId) + ". Acknowledge now.",
              "{\"incidentId\":\"" + id + "\"}", unread ? null : ts(routedAt.plusSeconds(300)), ts(routedAt));
        }
      }
      created++;
    }
    jdbc.update("INSERT INTO platform_setting(key, value) VALUES (?, 'true'::jsonb) ON CONFLICT (key) DO NOTHING", FLAG);
    log.info("Pilot incidents ready: {} records", created);
  }

  private UUID userForStation(String stationPath, String role, String domain) {
    // nearest pilot account of this role whose scope is the station or an ancestor command
    List<UUID> r = jdbc.queryForList(
        "SELECT u.id FROM app_user u JOIN org_node n ON n.id = u.scope_node_id WHERE u.role = ? AND u.email LIKE ? AND ? LIKE n.path || '%' ORDER BY n.depth DESC LIMIT 1",
        UUID.class, role, "%@" + domain, stationPath);
    return r.isEmpty() ? null : r.get(0);
  }

  private String stationName(UUID stationId) {
    return jdbc.queryForObject("SELECT name FROM station WHERE id = ?", String.class, stationId);
  }

  private void event(UUID inc, String type, UUID actor, Instant at, String data) {
    jdbc.update("INSERT INTO incident_event(incident_id, type, actor_id, data, created_at) VALUES (?, ?, ?, ?::jsonb, ?)", inc, type, actor, data, ts(at));
  }

  private static String json(String k, String v) {
    return "{\"" + k + "\":\"" + v.replace("\\", "\\\\").replace("\"", "\\\"") + "\"}";
  }

  private static Timestamp ts(Instant i) { return i == null ? null : Timestamp.from(i); }
}
