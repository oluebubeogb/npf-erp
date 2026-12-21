package ng.npf.erp.web;

import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import ng.npf.erp.common.AuthUser;
import ng.npf.erp.service.IncidentsService;
import ng.npf.erp.service.ScopeService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.sql.Timestamp;
import java.util.*;

import static ng.npf.erp.service.Notifier.map;

@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@RestController
public class OverviewController {
  private static final String OPEN = "('RECEIVED','UNDER_TRIAGE','ROUTED','AWAITING_ACK','ACKNOWLEDGED','ASSIGNED','EN_ROUTE','ON_SCENE')";
  private final JdbcTemplate jdbc; private final ScopeService scope;
  public OverviewController(JdbcTemplate jdbc, ScopeService scope) { this.jdbc = jdbc; this.scope = scope; }

  static Double pct(List<Double> v, int p) {
    if (v.isEmpty()) return null;
    List<Double> s = new ArrayList<>(v); Collections.sort(s);
    return s.get(Math.min(s.size() - 1, (int) Math.floor(p / 100.0 * s.size())));
  }
  private long count(String sql, Object... args) { Long n = jdbc.queryForObject(sql, Long.class, args); return n == null ? 0 : n; }
  private Map<String, Object> grouped(String sql, Object... args) {
    Map<String, Object> m = new LinkedHashMap<>();
    jdbc.queryForList(sql, args).forEach(r -> m.put((String) r.get("k"), ((Number) r.get("n")).longValue()));
    return m;
  }

  @GetMapping("/overview")
  public Map<String, Object> overview(@AuthenticationPrincipal AuthUser u) {
    var access = scope.accessFor(u);
    if (access.anonymisedOnly()) return map("anonymised", true, "mode", access.mode(), "zones", national());
    String pat = scope.likes(access)[0];
    String nodeJoin = "JOIN org_node n ON n.id = %s.org_node_id AND n.path LIKE ?";
    List<Map<String, Object>> recent = jdbc.queryForList("SELECT i.id, i.ref, i.category, i.priority, i.status, i.created_at AS \"createdAt\", i.escalation_level AS \"escalationLevel\", s.name AS station_name " +
        "FROM incident i LEFT JOIN station s ON s.id = i.owner_station_id WHERE i.scope_path LIKE ? AND i.status IN " + OPEN + " ORDER BY i.priority ASC, i.created_at DESC LIMIT 10", pat);
    for (Map<String, Object> r : recent) {
      Object name = r.remove("station_name");
      r.put("ownerStation", name == null ? null : map("name", name));
      if (r.get("createdAt") instanceof Timestamp t) r.put("createdAt", t.toInstant());
    }
    List<Double> ack = jdbc.queryForList("SELECT EXTRACT(EPOCH FROM (acknowledged_at - routed_at))::float8 FROM incident WHERE scope_path LIKE ? AND routed_at >= now() - interval '7 days' AND acknowledged_at IS NOT NULL", Double.class, pat);
    return map("anonymised", false, "mode", access.mode(),
        "byStatus", grouped("SELECT status AS k, count(*) AS n FROM incident WHERE scope_path LIKE ? GROUP BY status", pat),
        "openByPriority", grouped("SELECT priority AS k, count(*) AS n FROM incident WHERE scope_path LIKE ? AND status IN " + OPEN + " GROUP BY priority", pat),
        "stations", count("SELECT count(*) FROM station s " + nodeJoin.formatted("s"), pat),
        "activeStations", count("SELECT count(*) FROM station s " + nodeJoin.formatted("s") + " WHERE s.active", pat),
        "verifiedStations", count("SELECT count(*) FROM station s " + nodeJoin.formatted("s") + " WHERE s.verified", pat),
        "onDuty", count("SELECT count(DISTINCT p.id) FROM shift sh JOIN personnel p ON p.id = sh.personnel_id JOIN org_node n ON n.id = p.org_node_id AND n.path LIKE ? WHERE p.status <> 'INACTIVE' AND sh.starts_at <= now() AND sh.ends_at > now()", pat),
        "escalatedAwaiting", count("SELECT count(*) FROM incident WHERE scope_path LIKE ? AND status = 'AWAITING_ACK' AND escalation_level > 0", pat),
        "ackSeconds", map("p50", pct(ack, 50), "p90", pct(ack, 90), "n", ack.size()),
        "recent", recent);
  }

  /** Audited mode national view: per-zone counts only, no incident or personnel records. */
  private List<Map<String, Object>> national() {
    List<Map<String, Object>> out = new ArrayList<>();
    for (Map<String, Object> z : jdbc.queryForList("SELECT id, name, path FROM org_node WHERE type = 'ZONE' ORDER BY name")) {
      String p = z.get("path") + "%";
      out.add(map("zoneId", z.get("id"), "name", z.get("name"),
          "openIncidents", count("SELECT count(*) FROM incident WHERE scope_path LIKE ? AND status IN " + OPEN, p),
          "openP1", count("SELECT count(*) FROM incident WHERE scope_path LIKE ? AND status IN " + OPEN + " AND priority = 'P1'", p),
          "stations", count("SELECT count(*) FROM station s JOIN org_node n ON n.id = s.org_node_id WHERE n.path LIKE ?", p),
          "activeStations", count("SELECT count(*) FROM station s JOIN org_node n ON n.id = s.org_node_id WHERE n.path LIKE ? AND s.active", p),
          "onDuty", count("SELECT count(DISTINCT p.id) FROM shift sh JOIN personnel p ON p.id = sh.personnel_id JOIN org_node n ON n.id = p.org_node_id WHERE n.path LIKE ? AND p.status <> 'INACTIVE' AND sh.starts_at <= now() AND sh.ends_at > now()", p)));
    }
    return out;
  }
}
