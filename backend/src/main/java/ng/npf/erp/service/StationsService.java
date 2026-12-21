package ng.npf.erp.service;

import ng.npf.erp.common.ApiException;
import ng.npf.erp.common.AuthUser;
import ng.npf.erp.common.Crypto;
import ng.npf.erp.domain.Domain.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.*;

import static ng.npf.erp.service.Notifier.map;

@Service
public class StationsService {
  private final JdbcTemplate jdbc; private final StationRepo stations; private final OrgNodeRepo nodes; private final AuditService audit; private final ScopeService scope; private final HierarchyService hierarchy;
  public StationsService(JdbcTemplate jdbc, StationRepo stations, OrgNodeRepo nodes, AuditService audit, ScopeService scope, HierarchyService hierarchy) {
    this.jdbc = jdbc; this.stations = stations; this.nodes = nodes; this.audit = audit; this.scope = scope; this.hierarchy = hierarchy;
  }

  /** Rough national bounding box: rejects obviously wrong coordinates (swapped lat/lng etc.). */
  public static void checkCoords(double lat, double lng) {
    if (lat < 4.0 || lat > 14.0 || lng < 2.6 || lng > 14.8) throw ApiException.bad("Coordinates are outside Nigeria. Check latitude/longitude order.");
  }
  /** Patterns joined for `LIKE ANY(string_to_array(?, '|'))`. */
  public static String likeArg(String[] likes) { return String.join("|", likes); }

  private static final String SELECT = "SELECT s.id, s.org_node_id AS \"orgNodeId\", s.official_code AS \"officialCode\", " +
      "COALESCE(s.source_record_id, s.fct_source_record_id) AS \"sourceRecordId\", " +
      "COALESCE(pr.import_status, fr.import_status) AS \"sourceImportStatus\", " +
      "CASE WHEN s.fct_source_record_id IS NOT NULL THEN 'FCT public facilities' WHEN s.source_record_id IS NOT NULL THEN 'Plateau directory' ELSE NULL END AS \"sourceDataset\", " +
      "s.name, s.lat, s.lng, s.address, s.duty_phone AS \"dutyPhone\", n.operations_manager_name AS \"operationsManagerName\", n.operations_manager_phone AS \"operationsManagerPhone\", " +
      "ec.phones AS \"commandPhones\", ec.label AS \"commandContactLabel\", " +
      "s.verified, s.active, n.path, n.type AS \"nodeType\", ST_AsGeoJSON(s.aor) AS aor " +
      "FROM station s JOIN org_node n ON n.id = s.org_node_id " +
      "LEFT JOIN plateau_facility_review pr ON pr.source_record_id = s.source_record_id " +
      "LEFT JOIN fct_facility_source fr ON fr.source_record_id = s.fct_source_record_id " +
      "LEFT JOIN LATERAL (SELECT string_agg(c.phone, ', ' ORDER BY c.id) AS phones, min(c.label) AS label " +
      "FROM org_node_public_contact c JOIN org_node cn ON cn.id = c.org_node_id " +
      "WHERE n.path LIKE '%' || cn.id::text || '/%') ec ON true ";

  private List<Map<String, Object>> rows(String sql, Object... args) {
    List<Map<String, Object>> out = jdbc.queryForList(sql, args);
    for (Map<String, Object> r : out) { Object a = r.get("aor"); r.put("aor", a == null ? null : Crypto.parseMap((String) a)); }
    return out;
  }

  public List<Map<String, Object>> list(AuthUser u) {
    var access = scope.accessFor(u);
    scope.operational(access);
    return rows(SELECT + "WHERE n.path LIKE ANY(string_to_array(?, '|')) ORDER BY s.name", likeArg(scope.likes(access)));
  }

  public Map<String, Object> get(AuthUser u, UUID id) {
    List<Map<String, Object>> r = rows(SELECT + "WHERE s.id = ?", id);
    if (r.isEmpty()) throw ApiException.notFound("Station not found");
    scope.check(scope.accessFor(u), (String) r.get(0).get("path"));
    return r.get(0);
  }

  private void checkGeoJson(Map<String, Object> g) {
    Object t = g == null ? null : g.get("type");
    if (!"Polygon".equals(t) && !"MultiPolygon".equals(t)) throw ApiException.bad("AOR must be a GeoJSON Polygon or MultiPolygon");
  }

  public void writeAor(UUID stationId, Map<String, Object> geo) {
    try {
      jdbc.update("UPDATE station SET aor = ST_Multi(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(?), 4326))) WHERE id = ?", Crypto.json(geo), stationId);
    } catch (org.springframework.dao.DataAccessException e) {
      String m = String.valueOf(e.getMostSpecificCause().getMessage()).split("\n")[0];
      throw ApiException.bad("Invalid AOR polygon: " + m);
    }
  }

  public Map<String, Object> create(AuthUser u, UUID parentId, String type, String name, String code, double lat, double lng, String address, String dutyPhone,
                                    String managerName, String managerPhone, Map<String, Object> aor) {
    checkCoords(lat, lng);
    if (aor != null) checkGeoJson(aor);
    OrgNode node = hierarchy.create(u, parentId, type, name, code, managerName, managerPhone);
    Station s = new Station();
    s.id = UUID.randomUUID(); s.orgNodeId = node.id; s.officialCode = node.code; s.name = node.name; s.lat = lat; s.lng = lng; s.address = address; s.dutyPhone = dutyPhone;
    stations.saveAndFlush(s);
    if (aor != null) writeAor(s.id, aor);
    audit.record(new AuditService.Entry("station.created").actor(u).target("Station", s.id).scope(node.path).data("lat", lat, "lng", lng, "code", node.code, "hasAor", aor != null));
    return get(u, s.id);
  }

  public Map<String, Object> update(AuthUser u, UUID id, Double lat, Double lng, String address, String dutyPhone, String name, String officialCode,
                                    String managerName, String managerPhone, Boolean active) {
    Map<String, Object> before = get(u, id);
    Station s = stations.findById(id).orElseThrow();
    OrgNode node = nodes.findById(s.orgNodeId).orElseThrow(() -> ApiException.notFound("Station hierarchy entry not found"));
    boolean moved = (lat != null && lat != s.lat) || (lng != null && lng != s.lng);
    if (moved) checkCoords(lat != null ? lat : s.lat, lng != null ? lng : s.lng);
    Map<String, Object> after = new LinkedHashMap<>();
    if (lat != null) { s.lat = lat; after.put("lat", lat); }
    if (lng != null) { s.lng = lng; after.put("lng", lng); }
    if (address != null) { s.address = address; after.put("address", address); }
    if (dutyPhone != null) { s.dutyPhone = dutyPhone.isBlank() ? null : dutyPhone.trim(); after.put("dutyPhone", s.dutyPhone); }
    if (name != null) { node.name = name.trim(); s.name = node.name; after.put("name", node.name); }
    if (officialCode != null) {
      String c = officialCode.trim().toUpperCase();
      nodes.findByCode(c).filter(existing -> !existing.id.equals(node.id)).ifPresent(existing -> { throw ApiException.conflict("Code already used"); });
      node.code = c; s.officialCode = c; after.put("officialCode", c);
    }
    if (managerName != null) { node.operationsManagerName = managerName.isBlank() ? null : managerName.trim(); after.put("operationsManagerName", node.operationsManagerName); }
    if (managerPhone != null) { node.operationsManagerPhone = managerPhone.isBlank() ? null : managerPhone.trim(); after.put("operationsManagerPhone", node.operationsManagerPhone); }
    if (active != null) { s.active = active; after.put("active", active); }
    // moving a station voids its verification until re-checked
    if (moved) { s.verified = false; s.verifiedAt = null; s.verifiedById = null; }
    node.updatedAt = Instant.now(); nodes.save(node);
    s.updatedAt = Instant.now();
    stations.saveAndFlush(s);
    audit.record(new AuditService.Entry("station.updated").actor(u).target("Station", id).scope((String) before.get("path"))
        .data("before", map("name", before.get("name"), "officialCode", before.get("officialCode"), "lat", before.get("lat"), "lng", before.get("lng"), "address", before.get("address"), "dutyPhone", before.get("dutyPhone"), "operationsManagerName", before.get("operationsManagerName"), "active", before.get("active")), "after", after));
    return get(u, id);
  }

  public Map<String, Object> verify(AuthUser u, UUID id) {
    Map<String, Object> st = get(u, id);
    Station s = stations.findById(id).orElseThrow();
    s.verified = true; s.verifiedAt = Instant.now(); s.verifiedById = u.id(); s.updatedAt = Instant.now();
    stations.saveAndFlush(s);
    audit.record(new AuditService.Entry("station.verified").actor(u).target("Station", id).scope((String) st.get("path")).data("lat", s.lat, "lng", s.lng));
    return get(u, id);
  }

  public Map<String, Object> setAor(AuthUser u, UUID id, Map<String, Object> geo) {
    Map<String, Object> st = get(u, id);
    if (geo != null) { checkGeoJson(geo); writeAor(id, geo); }
    else jdbc.update("UPDATE station SET aor = NULL WHERE id = ?", id);
    audit.record(new AuditService.Entry(geo != null ? "station.aor_set" : "station.aor_cleared").actor(u).target("Station", id).scope((String) st.get("path")));
    return get(u, id);
  }

  /**
   * Routing recommendation: stations whose AOR contains the point first, then nearest by distance.
   * Distance is a fallback, not proof of the fastest route. Only active stations inside the scope patterns.
   */
  public List<Map<String, Object>> candidates(double lat, double lng, String[] likes, int limit) {
    List<Map<String, Object>> rows = jdbc.queryForList(
        "WITH pt AS (SELECT ST_SetSRID(ST_MakePoint(?, ?), 4326) AS g) " +
        "SELECT s.id, s.name, s.official_code, s.verified, n.path, ST_Distance(s.location, pt.g::geography) AS distance_m, COALESCE(ST_Contains(s.aor, pt.g), false) AS in_aor " +
        "FROM station s JOIN org_node n ON n.id = s.org_node_id, pt WHERE s.active = true AND (s.source_record_id IS NULL AND s.fct_source_record_id IS NULL OR s.verified = true) AND n.path LIKE ANY(string_to_array(?, '|')) " +
        "ORDER BY in_aor DESC, distance_m ASC LIMIT ?", lng, lat, likeArg(likes), limit);
    List<Map<String, Object>> out = new ArrayList<>();
    for (Map<String, Object> r : rows) {
      Long onDuty = jdbc.queryForObject("SELECT count(*) FROM shift sh JOIN org_node n ON n.id = sh.org_node_id WHERE sh.starts_at <= now() AND sh.ends_at > now() AND n.path LIKE ?",
          Long.class, r.get("path") + "%");
      boolean inAor = (Boolean) r.get("in_aor"), verified = (Boolean) r.get("verified");
      double d = ((Number) r.get("distance_m")).doubleValue();
      List<String> reasons = new ArrayList<>();
      reasons.add(inAor ? "Inside station area of responsibility" : String.format(Locale.ROOT, "Nearest by straight-line distance (%.1f km)", d / 1000));
      if (!verified) reasons.add("Station GPS not yet verified");
      reasons.add(onDuty > 0 ? onDuty + " on duty now" : "No one on duty - not dispatch-ready");
      String conf = inAor && verified && onDuty > 0 ? "HIGH" : (inAor || (verified && onDuty > 0)) ? "MEDIUM" : "LOW";
      out.add(map("stationId", r.get("id"), "name", r.get("name"), "officialCode", r.get("official_code"), "verified", verified, "distanceM", Math.round(d),
          "inAor", inAor, "onDuty", onDuty, "confidence", conf, "reasons", reasons));
    }
    return out;
  }

  public List<Map<String, Object>> nearest(AuthUser u, double lat, double lng, int limit) {
    return candidates(lat, lng, scope.likes(scope.accessFor(u)), Math.min(Math.max(limit, 1), 20));
  }
}
