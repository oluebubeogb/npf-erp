package ng.npf.erp.service;

import ng.npf.erp.common.ApiException;

import ng.npf.erp.common.AuthUser;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.*;

import static ng.npf.erp.service.Notifier.map;

/**
 * Global search / auto-suggest. Every query is filtered by the caller's role and hierarchy scope (the same rules as the
 * list endpoints), so a result never reveals a record the user could not open. Matching is typo tolerant (pg_trgm via
 * npf_match) across the typed text and any synonyms the client adds; "intents" (e.g. unacknowledged, escalated, P1,
 * a category) filter incidents even when no word matches.
 */
@Service
public class SearchService {
  static final List<String> OPEN = List.of("RECEIVED", "UNDER_TRIAGE", "ROUTED", "AWAITING_ACK", "ACKNOWLEDGED", "ASSIGNED", "EN_ROUTE", "ON_SCENE", "RESOLVED");
  static final List<String> PERSONNEL_ROLES = List.of("SUPER_ADMIN", "ZONE_ADMIN", "COMMAND_ADMIN", "AREA_ADMIN", "DPO", "UNIT_HEAD", "DISPATCHER", "AUDITOR");
  static final List<String> USER_ROLES = List.of("SUPER_ADMIN", "ZONE_ADMIN", "COMMAND_ADMIN", "AREA_ADMIN", "DPO", "UNIT_HEAD", "AUDITOR");
  static final List<String> AUDIT_ROLES = List.of("SUPER_ADMIN", "AUDITOR", "ZONE_ADMIN", "COMMAND_ADMIN", "AREA_ADMIN", "DPO");
  static final double MIN = 0.32;

  private final JdbcTemplate jdbc; private final ScopeService scope;
  public SearchService(JdbcTemplate jdbc, ScopeService scope) { this.jdbc = jdbc; this.scope = scope; }

  static String clean(String s) { return s == null ? "" : s.toLowerCase(Locale.ROOT).replaceAll("[%_|\\\\]", " ").replaceAll("\\s+", " ").trim(); }

  public Map<String, Object> suggest(AuthUser u, String q, String terms, String intents) {
    LinkedHashSet<String> ts = new LinkedHashSet<>();
    String main = clean(q);
    if (main.length() > 80) main = main.substring(0, 80);
    if (!main.isEmpty()) ts.add(main);
    if (terms != null) for (String t : terms.split("\\|")) { String c = clean(t); if (c.length() >= 2 && ts.size() < 8) ts.add(c.length() > 60 ? c.substring(0, 60) : c); }
    Set<String> in = new LinkedHashSet<>();
    if (intents != null) for (String i : intents.split(",")) { String c = i.trim(); if (!c.isEmpty() && in.size() < 6) in.add(c); }
    if (ts.isEmpty() && in.isEmpty()) return map("results", List.of());

    String T = String.join("|", ts);
    var access = scope.accessFor(u);
    String L = StationsService.likeArg(scope.likes(access));
    List<Map<String, Object>> out = new ArrayList<>();

    if (!ts.isEmpty()) {
      // Commands and formations (stations are listed separately).
      if (access.anonymisedOnly()) {
        out.addAll(rows("node", jdbc.queryForList(
            "SELECT n.id::text AS id, n.name AS title, n.type AS kind, n.code AS sub, greatest(npf_match(n.name, string_to_array(?, '|')), npf_match(n.code, string_to_array(?, '|'))) AS score " +
            "FROM org_node n WHERE n.type = 'ZONE' ORDER BY score DESC LIMIT 6", T, T)));
      } else {
        out.addAll(rows("node", jdbc.queryForList(
            "SELECT * FROM (SELECT n.id::text AS id, n.name AS title, n.type AS kind, n.code AS sub, greatest(npf_match(n.name, string_to_array(?, '|')), npf_match(n.code, string_to_array(?, '|'))) AS score " +
            "FROM org_node n WHERE n.path LIKE ANY(string_to_array(?, '|')) AND NOT EXISTS (SELECT 1 FROM station s WHERE s.org_node_id = n.id)) x " +
            "WHERE score >= ? ORDER BY score DESC, title LIMIT 6", T, T, L, MIN)));
        out.addAll(rows("station", jdbc.queryForList(
            "SELECT * FROM (SELECT s.id::text AS id, s.name AS title, s.official_code AS sub, s.address AS extra, s.lat, s.lng, s.verified, " +
            "greatest(npf_match(s.name, string_to_array(?, '|')), npf_match(s.official_code, string_to_array(?, '|')), npf_match(s.address, string_to_array(?, '|')) * 0.9) AS score " +
            "FROM station s JOIN org_node n ON n.id = s.org_node_id WHERE s.active AND n.path LIKE ANY(string_to_array(?, '|'))) x WHERE score >= ? ORDER BY score DESC, title LIMIT 6", T, T, T, L, MIN)));
        if (u.is(PERSONNEL_ROLES.toArray(String[]::new))) out.addAll(rows("officer", jdbc.queryForList(
            "SELECT * FROM (SELECT p.id::text AS id, p.full_name AS title, p.rank || ' · ' || p.force_number AS sub, n.name AS extra, " +
            "greatest(npf_match(p.full_name, string_to_array(?, '|')), npf_match(p.force_number, string_to_array(?, '|')), npf_match(p.rank, string_to_array(?, '|')) * 0.8) AS score " +
            "FROM personnel p JOIN org_node n ON n.id = p.org_node_id WHERE p.status <> 'INACTIVE' AND n.path LIKE ANY(string_to_array(?, '|'))) x WHERE score >= ? ORDER BY score DESC, title LIMIT 6", T, T, T, L, MIN)));
      }
      if (u.is(USER_ROLES.toArray(String[]::new))) {
        boolean all = u.is("SUPER_ADMIN", "AUDITOR");
        out.addAll(rows("user", jdbc.queryForList(
            "SELECT * FROM (SELECT au.id::text AS id, au.full_name AS title, au.email AS sub, au.role AS kind, n.name AS extra, " +
            "greatest(npf_match(au.full_name, string_to_array(?, '|')), npf_match(au.email, string_to_array(?, '|')), npf_match(replace(au.role, '_', ' '), string_to_array(?, '|')) * 0.8) AS score " +
            "FROM app_user au JOIN org_node n ON n.id = au.scope_node_id WHERE au.email NOT LIKE 'former-pilot-%@invalid.local' AND (? OR n.path LIKE ?)) x WHERE score >= ? ORDER BY score DESC, title LIMIT 6",
            T, T, T, all, u.scopePath() + "%", MIN)));
      }
      if (u.is(AUDIT_ROLES.toArray(String[]::new))) {
        boolean all = u.is("SUPER_ADMIN", "AUDITOR");
        out.addAll(rows("audit", jdbc.queryForList(
            "SELECT * FROM (SELECT a.id::text AS id, a.action AS title, coalesce(au.full_name, 'System') AS sub, a.reason AS extra, a.at, a.flagged, " +
            "greatest(npf_match(replace(replace(a.action, '.', ' '), '_', ' '), string_to_array(?, '|')), npf_match(a.reason, string_to_array(?, '|')) * 0.9, npf_match(au.full_name, string_to_array(?, '|')) * 0.85) AS score " +
            "FROM audit_event a LEFT JOIN app_user au ON au.id = a.actor_id WHERE a.at > now() - interval '180 days' AND (? OR a.scope_path LIKE ?)) x " +
            "WHERE score >= ? ORDER BY score DESC, at DESC LIMIT 5", T, T, T, all, u.scopePath() + "%", MIN)));
      }
    }

    if (!access.anonymisedOnly()) {
      StringBuilder where = new StringBuilder();
      List<Object> args = new ArrayList<>();
      for (String i : in) {
        switch (i) {
          case "unacked" -> where.append(" AND i.status = 'AWAITING_ACK'");
          case "escalated" -> where.append(" AND i.escalation_level > 0 AND i.status IN ('AWAITING_ACK','ROUTED')");
          case "open" -> where.append(" AND i.status IN ('" + String.join("','", OPEN) + "')");
          case "closed" -> where.append(" AND i.status IN ('CLOSED','DUPLICATE','CANCELLED','FALSE_REPORT','UNABLE_TO_RESPOND')");
          case "unrouted" -> where.append(" AND i.status IN ('RECEIVED','UNDER_TRIAGE')");
          case "p1", "p2", "p3", "p4" -> where.append(" AND i.priority = '").append(i.toUpperCase(Locale.ROOT)).append("'");
          default -> { if (i.startsWith("cat:") && i.length() < 60) { where.append(" AND lower(i.category) = ?"); args.add(i.substring(4).toLowerCase(Locale.ROOT)); } }
        }
      }
      boolean filtered = where.length() > 0;
      String scoreExpr = ts.isEmpty() ? "0.5" : "greatest(npf_match(i.ref, string_to_array(?, '|')), npf_match(i.category, string_to_array(?, '|')), " +
          "npf_match(i.address, string_to_array(?, '|')) * 0.9, npf_match(i.description, string_to_array(?, '|')) * 0.75, npf_match(s.name, string_to_array(?, '|')) * 0.8)";
      List<Object> all = new ArrayList<>();
      if (!ts.isEmpty()) for (int k = 0; k < 5; k++) all.add(T);
      all.add(L); all.add(u.id());
      all.addAll(args);
      String sql = "SELECT * FROM (SELECT i.id::text AS id, i.ref AS title, i.category AS sub, s.name AS extra, i.priority, i.status, i.escalation_level AS \"escalationLevel\", i.created_at AS at, " +
          scoreExpr + " AS score FROM incident i LEFT JOIN station s ON s.id = i.owner_station_id " +
          "WHERE (i.scope_path LIKE ANY(string_to_array(?, '|')) OR i.id IN (SELECT a.incident_id FROM assignment a JOIN personnel p ON p.id = a.personnel_id WHERE p.user_id = ?))" + where + ") x " +
          (filtered ? "" : "WHERE score >= " + MIN + " ") + "ORDER BY score DESC, at DESC LIMIT 8";
      out.addAll(rows("incident", jdbc.queryForList(sql, all.toArray())));
    }
    return map("results", out);
  }

  /**
   * Lookup list for combobox pickers: type = station | node | officer | user. With an empty q the first `limit` items
   * (alphabetical) are returned so the list opens with suggestions; otherwise fuzzy (pg_trgm) matches, best first.
   * Scope and role rules are the same as the list endpoints. Output: {results:[{id,label,sub,kind}]}.
   */
  public Map<String, Object> lookup(AuthUser u, String type, String q, Integer limit) {
    String t = clean(q);
    if (t.length() > 60) t = t.substring(0, 60);
    int lim = Math.min(Math.max(limit == null ? 20 : limit, 1), 50);
    var access = scope.accessFor(u);
    String L = StationsService.likeArg(scope.likes(access));
    List<Map<String, Object>> r;
    switch (type == null ? "" : type) {
      case "station" -> {
        scope.operational(access);
        r = jdbc.queryForList("SELECT * FROM (SELECT s.id::text AS id, s.name AS label, s.official_code AS sub, n.type AS kind, n.id::text AS \"nodeId\", " +
            "CASE WHEN ? = '' THEN 1 ELSE greatest(npf_match(s.name, string_to_array(?, '|')), npf_match(s.official_code, string_to_array(?, '|')), npf_match(s.address, string_to_array(?, '|')) * 0.9) END AS score " +
            "FROM station s JOIN org_node n ON n.id = s.org_node_id WHERE s.active AND n.path LIKE ANY(string_to_array(?, '|'))) x WHERE score >= ? ORDER BY score DESC, label LIMIT " + lim,
            t, t, t, t, L, t.isEmpty() ? 1 : MIN);
      }
      case "node" -> {
        if (access.anonymisedOnly()) {
          r = jdbc.queryForList("SELECT n.id::text AS id, n.name AS label, n.code AS sub, n.type AS kind, 1 AS score FROM org_node n WHERE n.type = 'ZONE' ORDER BY label LIMIT " + lim);
        } else {
          r = jdbc.queryForList("SELECT * FROM (SELECT n.id::text AS id, n.name AS label, n.code AS sub, n.type AS kind, " +
              "CASE WHEN ? = '' THEN 1 ELSE greatest(npf_match(n.name, string_to_array(?, '|')), npf_match(n.code, string_to_array(?, '|'))) END AS score " +
              "FROM org_node n WHERE n.path LIKE ANY(string_to_array(?, '|'))) x WHERE score >= ? ORDER BY score DESC, label LIMIT " + lim,
              t, t, t, L, t.isEmpty() ? 1 : MIN);
        }
      }
      case "officer" -> {
        scope.operational(access);
        if (!u.is(PERSONNEL_ROLES.toArray(String[]::new))) throw ApiException.forbidden("Not allowed");
        r = jdbc.queryForList("SELECT * FROM (SELECT p.id::text AS id, p.full_name AS label, p.rank || ' · ' || p.force_number AS sub, n.name AS kind, " +
            "CASE WHEN ? = '' THEN 1 ELSE greatest(npf_match(p.full_name, string_to_array(?, '|')), npf_match(p.force_number, string_to_array(?, '|')), npf_match(p.rank, string_to_array(?, '|')) * 0.8) END AS score " +
            "FROM personnel p JOIN org_node n ON n.id = p.org_node_id WHERE p.status <> 'INACTIVE' AND n.path LIKE ANY(string_to_array(?, '|'))) x WHERE score >= ? ORDER BY score DESC, label LIMIT " + lim,
            t, t, t, t, L, t.isEmpty() ? 1 : MIN);
      }
      case "user" -> {
        if (!u.is(USER_ROLES.toArray(String[]::new))) throw ApiException.forbidden("Not allowed");
        boolean all = u.is("SUPER_ADMIN", "AUDITOR");
        r = jdbc.queryForList("SELECT * FROM (SELECT au.id::text AS id, au.full_name AS label, au.email AS sub, au.role AS kind, " +
            "CASE WHEN ? = '' THEN 1 ELSE greatest(npf_match(au.full_name, string_to_array(?, '|')), npf_match(au.email, string_to_array(?, '|')), npf_match(replace(au.role, '_', ' '), string_to_array(?, '|')) * 0.8) END AS score " +
            "FROM app_user au JOIN org_node n ON n.id = au.scope_node_id WHERE au.email NOT LIKE 'former-pilot-%@invalid.local' AND (? OR n.path LIKE ?)) x WHERE score >= ? ORDER BY score DESC, label LIMIT " + lim,
            t, t, t, t, all, u.scopePath() + "%", t.isEmpty() ? 1 : MIN);
      }
      default -> throw ApiException.bad("type must be station, node, officer or user");
    }
    r.forEach(x -> x.remove("score"));
    return map("results", r);
  }

  /**
   * Officer picker for assigning to an incident: scope-checked, fuzzy on name/rank/force number/unit. Officers on duty
   * come first, then officers posted to the incident's owner station, then by distance from the incident (or the
   * owner station) to the officer's own station.
   */
  public Map<String, Object> lookup(AuthUser u, String type, String q, Integer limit, UUID incidentId) {
    if (incidentId == null || !"officer".equals(type)) return lookup(u, type, q, limit);
    String t = clean(q);
    if (t.length() > 60) t = t.substring(0, 60);
    int lim = Math.min(Math.max(limit == null ? 20 : limit, 1), 50);
    var access = scope.accessFor(u);
    scope.operational(access);
    if (!u.is(PERSONNEL_ROLES.toArray(String[]::new))) throw ApiException.forbidden("Not allowed");
    String L = StationsService.likeArg(scope.likes(access));
    List<Map<String, Object>> inc = jdbc.queryForList(
        "SELECT coalesce(i.lat, os.lat) AS lat, coalesce(i.lng, os.lng) AS lng, os.org_node_id AS owner_node FROM incident i LEFT JOIN station os ON os.id = i.owner_station_id " +
        "WHERE i.id = ? AND (i.scope_path LIKE ANY(string_to_array(?, '|')) OR i.id IN (SELECT a.incident_id FROM assignment a JOIN personnel p ON p.id = a.personnel_id WHERE p.user_id = ?))",
        incidentId, L, u.id());
    if (inc.isEmpty()) throw ApiException.notFound("Incident not found");
    Double lat = inc.get(0).get("lat") == null ? null : ((Number) inc.get(0).get("lat")).doubleValue();
    Double lng = inc.get(0).get("lng") == null ? null : ((Number) inc.get(0).get("lng")).doubleValue();
    UUID ownerNode = (UUID) inc.get(0).get("owner_node");
    String ownerPath = ownerNode == null ? "#none#" : jdbc.queryForObject("SELECT path FROM org_node WHERE id = ?", String.class, ownerNode);
    List<Map<String, Object>> r = jdbc.queryForList(
        "SELECT * FROM (SELECT p.id::text AS id, p.full_name AS label, p.rank, p.force_number AS \"forceNumber\", n.name AS unit, " +
        "EXISTS (SELECT 1 FROM shift sh WHERE sh.personnel_id = p.id AND sh.starts_at <= now() AND sh.ends_at > now()) AS \"onDuty\", " +
        "(n.path LIKE ?) AS \"sameStation\", " +
        "CASE WHEN ?::float8 IS NULL THEN NULL ELSE (SELECT round(ST_DistanceSphere(ST_MakePoint(s.lng, s.lat), ST_MakePoint(?::float8, ?::float8))) FROM station s JOIN org_node sn ON sn.id = s.org_node_id " +
        "WHERE s.active AND n.path LIKE sn.path || '%' ORDER BY length(sn.path) DESC LIMIT 1) END AS \"distanceM\", " +
        "CASE WHEN ? = '' THEN 1 ELSE greatest(npf_match(p.full_name, string_to_array(?, '|')), npf_match(p.force_number, string_to_array(?, '|')), npf_match(p.rank, string_to_array(?, '|')) * 0.8, npf_match(n.name, string_to_array(?, '|')) * 0.8) END AS score " +
        "FROM personnel p JOIN org_node n ON n.id = p.org_node_id WHERE p.status <> 'INACTIVE' AND n.path LIKE ANY(string_to_array(?, '|'))) x WHERE score >= ? " +
        "ORDER BY \"onDuty\" DESC, \"sameStation\" DESC, \"distanceM\" ASC NULLS LAST, score DESC, label LIMIT " + lim,
        ownerPath + "%", lat, lng, lat, t, t, t, t, t, L, t.isEmpty() ? 1 : MIN);
    r.forEach(x -> x.remove("score"));
    return map("results", r);
  }

  private static List<Map<String, Object>> rows(String type, List<Map<String, Object>> rs) {
    rs.forEach(r -> r.put("type", type));
    return rs;
  }
}
