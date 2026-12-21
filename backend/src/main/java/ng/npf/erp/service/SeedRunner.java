package ng.npf.erp.service;

import ng.npf.erp.common.Crypto;
import ng.npf.erp.common.Env;
import ng.npf.erp.domain.Domain.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.*;

import static ng.npf.erp.service.Notifier.map;

/**
 * Idempotent seed, run by the API on every start.
 * - Pilot hierarchy (FCT and Lagos), stations with GPS and areas of responsibility, and default escalation rules if missing.
 * - SUPER_ADMIN accounts from comma-separated SUPER_ADMIN_EMAIL / SUPER_ADMIN_PASSWORD (never hardcoded).
 *   Missing configured accounts are created; existing accounts are never modified.
 * - Pilot accounts and officers only when SEED_PILOT_DATA=true, with SEED_USER_PASSWORD (never hardcoded).
 */
@Component
@Order(1)
@ConditionalOnProperty(name = "NPF_ROLE", havingValue = "api", matchIfMissing = true)
public class SeedRunner implements ApplicationRunner {
  private static final Logger log = LoggerFactory.getLogger("Seed");
  private final OrgNodeRepo nodes; private final StationRepo stations; private final UserRepo users; private final PersonnelRepo personnel; private final ShiftRepo shifts;
  private final RuleRepo rules; private final PlatformService platform; private final AuditService audit; private final PasswordEncoder encoder; private final Crypto crypto;
  private final JdbcTemplate jdbc; private final Env env; private final PilotIncidentSeed pilotIncidents;

  public SeedRunner(OrgNodeRepo nodes, StationRepo stations, UserRepo users, PersonnelRepo personnel, ShiftRepo shifts, RuleRepo rules, PlatformService platform,
                    AuditService audit, PasswordEncoder encoder, Crypto crypto, JdbcTemplate jdbc, Env env, PilotIncidentSeed pilotIncidents) {
    this.nodes = nodes; this.stations = stations; this.users = users; this.personnel = personnel; this.shifts = shifts; this.rules = rules; this.platform = platform;
    this.audit = audit; this.encoder = encoder; this.crypto = crypto; this.jdbc = jdbc; this.env = env; this.pilotIncidents = pilotIncidents;
  }

  private OrgNode node(String code, String type, String name, OrgNode parent) {
    return nodes.findByCode(code).orElseGet(() -> {
      OrgNode n = new OrgNode();
      n.id = UUID.randomUUID(); n.code = code; n.type = type; n.name = name; n.parentId = parent == null ? null : parent.id;
      n.path = (parent == null ? "/" : parent.path) + n.id + "/"; n.depth = parent == null ? 0 : parent.depth + 1;
      return nodes.save(n);
    });
  }

  private OrgNode station(String code, String type, String name, OrgNode parent, double lat, double lng, double[] box, String address, String phone) {
    OrgNode n = node(code, type, name, parent);
    if (stations.findByOrgNodeId(n.id).isEmpty()) {
      Station s = new Station();
      s.id = UUID.randomUUID(); s.orgNodeId = n.id; s.officialCode = code; s.name = name; s.lat = lat; s.lng = lng; s.address = address; s.dutyPhone = phone;
      stations.saveAndFlush(s);
      if (box != null) {
        double la1 = box[0], ln1 = box[1], la2 = box[2], ln2 = box[3];
        List<List<Double>> ring = List.of(List.of(ln1, la1), List.of(ln2, la1), List.of(ln2, la2), List.of(ln1, la2), List.of(ln1, la1));
        jdbc.update("UPDATE station SET aor = ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(?), 4326)) WHERE id = ?", Crypto.json(map("type", "Polygon", "coordinates", List.of(ring))), s.id);
      }
    }
    return n;
  }

  @Override
  public void run(ApplicationArguments args) {
    // NPF structure for the pilot (Force HQ > Zone > Command > Area Command > Division > Post / Unit). Confirm codes with NPF ICT before go-live.
    OrgNode fhq = node("FHQ", "FORCE_HQ", "Force Headquarters, Abuja", null);
    OrgNode z7 = node("Z7", "ZONE", "Zone 7 Headquarters, Abuja", fhq);
    OrgNode z2 = node("Z2", "ZONE", "Zone 2 Headquarters, Onikan Lagos", fhq);
    // Plateau hierarchy scaffold from NPF Zone 4 public structure and Plateau Command's 2023
    // PPRO division listing. Confirm the current establishment with Plateau Command before operational use.
    OrgNode z4 = node("Z4", "ZONE", "Zone 4 Headquarters, Makurdi", fhq);
    OrgNode plateau = node("PLT", "STATE_COMMAND", "Plateau State Police Command", z4);
    OrgNode pltMetro = node("PLT-METRO-AC", "AREA_COMMAND", "Jos Metro Area Command", plateau);
    OrgNode pltBukuru = node("PLT-BUKURU-AC", "AREA_COMMAND", "Bukuru Area Command", plateau);
    OrgNode pltLangtang = node("PLT-LANGTANG-AC", "AREA_COMMAND", "Langtang Area Command", plateau);
    OrgNode pltPankshin = node("PLT-PANKSHIN-AC", "AREA_COMMAND", "Pankshin Area Command", plateau);
    // Area Command -> Division groupings listed in the Plateau State Command PPRO release (2023).
    for (String[] d : new String[][] {
        {"PLT-A-DIV", "A Division", "PLT-METRO-AC"}, {"PLT-LARANTO-DIV", "Laranto Division", "PLT-METRO-AC"},
        {"PLT-BASSA-DIV", "Bassa Division", "PLT-METRO-AC"}, {"PLT-ANGWARE-DIV", "Angware Division", "PLT-METRO-AC"},
        {"PLT-C-DIV", "C Division", "PLT-METRO-AC"}, {"PLT-NASARAWA-GWONG-DIV", "Nasarawa Gwong Division", "PLT-METRO-AC"},
        {"PLT-JENGRE-DIV", "Jengre Division", "PLT-METRO-AC"}, {"PLT-ANGWAN-ROGO-DIV", "Angwan Rogo Division", "PLT-METRO-AC"},
        {"PLT-ANGLO-JOS-DIV", "Anglo-Jos Division", "PLT-BUKURU-AC"}, {"PLT-RIYOM-DIV", "Riyom Division", "PLT-BUKURU-AC"},
        {"PLT-KADUNA-VOM-DIV", "Kaduna-Vom Division", "PLT-BUKURU-AC"}, {"PLT-BARKIN-LADI-DIV", "Barkin Ladi Division", "PLT-BUKURU-AC"},
        {"PLT-RANTYA-DIV", "Rantya Division", "PLT-BUKURU-AC"}, {"PLT-B-DIV", "B Division", "PLT-BUKURU-AC"},
        {"PLT-WASE-DIV", "Wase Division", "PLT-LANGTANG-AC"}, {"PLT-BASHAR-DIV", "Bashar Division", "PLT-LANGTANG-AC"},
        {"PLT-LANGTANG-NORTH-DIV", "Langtang North Division", "PLT-LANGTANG-AC"}, {"PLT-LANGTANG-SOUTH-DIV", "Langtang South Division", "PLT-LANGTANG-AC"},
        {"PLT-NAMU-DIV", "Namu Division", "PLT-LANGTANG-AC"}, {"PLT-QUAAN-PAN-DIV", "Qua'an Pan Division", "PLT-LANGTANG-AC"},
        {"PLT-SHENDAM-DIV", "Shendam Division", "PLT-LANGTANG-AC"}, {"PLT-MIKANG-DIV", "Mikang Division", "PLT-LANGTANG-AC"},
        {"PLT-PANKSHIN-DIV", "Pankshin Division", "PLT-PANKSHIN-AC"}, {"PLT-MANGU-DIV", "Mangu Division", "PLT-PANKSHIN-AC"},
        {"PLT-GINDIRI-DIV", "Gindiri Division", "PLT-PANKSHIN-AC"}, {"PLT-BOKKOS-DIV", "Bokkos Division", "PLT-PANKSHIN-AC"},
        {"PLT-KANKE-DIV", "Kanke Division", "PLT-PANKSHIN-AC"}, {"PLT-DENGI-KANAM-DIV", "Dengi/Kanam Division", "PLT-PANKSHIN-AC"}
    }) {
      OrgNode parent = switch (d[2]) {
        case "PLT-METRO-AC" -> pltMetro;
        case "PLT-BUKURU-AC" -> pltBukuru;
        case "PLT-LANGTANG-AC" -> pltLangtang;
        default -> pltPankshin;
      };
      node(d[0], "DIVISION", d[1], parent);
    }
    seedPlateauFacilities(pltMetro, pltBukuru, pltLangtang, pltPankshin);
    OrgNode fct = node("FCT", "FCT_COMMAND", "FCT Police Command", z7);
    node("NIG", "STATE_COMMAND", "Niger State Police Command", z7);
    node("KAD", "STATE_COMMAND", "Kaduna State Police Command", z7);
    OrgNode lag = node("LAG", "STATE_COMMAND", "Lagos State Police Command", z2);
    node("OGN", "STATE_COMMAND", "Ogun State Police Command", z2);

    Map<String, OrgNode> fctDivisions = seedFctHierarchy(fct);
    seedFctFacilities(fctDivisions);
    OrgNode garki = fctDivisions.get("FCT-DIV-GARKI");
    OrgNode wuse = fctDivisions.get("FCT-DIV-WUSE");
    OrgNode garkiUnit = node("FCT-GARKI-PATROL", "UNIT", "Garki Patrol Unit", garki);
    OrgNode wuseUnit = node("FCT-WUSE-PATROL", "UNIT", "Wuse Patrol Unit", wuse);

    OrgNode areaF = node("LAG-AREAF-AC", "AREA_COMMAND", "Area F Command, Ikeja", lag);
    OrgNode areaA = node("LAG-AREAA-AC", "AREA_COMMAND", "Area A Command, Lagos Island", lag);
    OrgNode ikeja = station("LAG-IKEJA-DIV", "DIVISION", "Ikeja Division", areaF, 6.6018, 3.3515, new double[]{6.590, 3.335, 6.612, 3.362}, "Obafemi Awolowo Way, Ikeja, Lagos", null);
    station("LAG-ALAUSA-DIV", "DIVISION", "Alausa Division", areaF, 6.6160, 3.3590, new double[]{6.612, 3.350, 6.625, 3.370}, "Alausa Secretariat Road, Ikeja, Lagos", null);
    station("LAG-OREGUN-DIV", "DIVISION", "Oregun Division", areaF, 6.6090, 3.3720, new double[]{6.600, 3.364, 6.618, 3.382}, "Kudirat Abiola Way, Oregun, Lagos", null);
    station("LAG-LIONBLD-DIV", "DIVISION", "Lion Building Division", areaA, 6.4520, 3.3960, new double[]{6.444, 3.388, 6.459, 3.404}, "Obalende Road, Lagos Island", null);
    station("LAG-EBUTEERO-DIV", "DIVISION", "Ebute Ero Division", areaA, 6.4600, 3.3850, new double[]{6.455, 3.378, 6.466, 3.392}, "Ebute Ero Market Road, Lagos Island", null);
    OrgNode ikejaUnit = node("LAG-IKEJA-RRS", "UNIT", "Ikeja Rapid Response Unit", ikeja);
    node("PMF", "SPECIAL_FORMATION", "Police Mobile Force", fhq);

    for (var r : EscalationService.DEFAULT_RULES) {
      if (rules.findByPriorityAndLevel(r.priority(), r.level()).isEmpty()) {
        EscalationRule e = new EscalationRule();
        e.id = UUID.randomUUID(); e.priority = r.priority(); e.level = r.level(); e.afterSeconds = r.afterSeconds(); e.target = r.target();
        rules.save(e);
      }
    }
    platform.putSettingIfAbsent(PlatformService.MODE, "\"AUDITED\"");
    platform.putSettingIfAbsent(PlatformService.ZONE_MINUTES, String.valueOf(env.zoneSessionDefaultMinutes));

    List<String> adminEmails = csvSetting("SUPER_ADMIN_EMAIL").stream().map(s -> s.toLowerCase()).toList();
    List<String> adminNames = csvSetting("SUPER_ADMIN_NAME");
    String password = System.getenv("SUPER_ADMIN_PASSWORD");
    if (!users.existsByRole("SUPER_ADMIN") && adminEmails.isEmpty()) {
      abort("no Super Admin exists and SUPER_ADMIN_EMAIL / SUPER_ADMIN_PASSWORD are not set.");
    }
    if (!adminEmails.isEmpty()) {
      if (password == null || password.isEmpty()) abort("SUPER_ADMIN_PASSWORD is required when SUPER_ADMIN_EMAIL is set.");
      if (password.length() < 12) abort("SUPER_ADMIN_PASSWORD must be at least 12 characters.");
      if (new HashSet<>(adminEmails).size() != adminEmails.size()) abort("SUPER_ADMIN_EMAIL contains a duplicate address.");
      for (String email : adminEmails) if (!email.matches("^[^\\s@,]+@[^\\s@,]+\\.[^\\s@,]+$")) abort("Invalid email in SUPER_ADMIN_EMAIL: " + email);
      if (!adminNames.isEmpty() && adminNames.size() != adminEmails.size()) {
        abort("SUPER_ADMIN_NAME must contain the same number of comma-separated names as SUPER_ADMIN_EMAIL.");
      }
      for (int i = 0; i < adminEmails.size(); i++) {
        String email = adminEmails.get(i);
        if (users.findByEmail(email).isPresent()) { log.info("Configured Super Admin exists - not modified: {}", email); continue; }
        AppUser u = new AppUser();
        String name = adminNames.isEmpty() ? null : adminNames.get(i);
        u.id = UUID.randomUUID(); u.email = email; u.fullName = adminName(email, adminEmails.size(), name); u.role = "SUPER_ADMIN"; u.scopeNodeId = fhq.id; u.passwordHash = encoder.encode(password);
        users.save(u);
        audit.record(new AuditService.Entry("seed.super_admin_created").target("User", u.id).data("email", email));
        log.info("Super Admin created: {} (two-step login enrolment on first sign-in)", email);
      }
    } else log.info("Super Admin exists - not modified");

    if (!"true".equalsIgnoreCase(Env.opt("SEED_PILOT_DATA", "false"))) return;
    String pw = Env.opt("SEED_USER_PASSWORD", "");
    if (pw.length() < 12) { log.error("SEED_PILOT_DATA=true needs SEED_USER_PASSWORD (min 12 chars); skipping pilot accounts"); return; }
    String hash = encoder.encode(pw);
    String domain = Env.opt("SEED_EMAIL_DOMAIN", "beuden.com.ng");
    mk("zone7.command@" + domain, "Abdullahi Musa Kwarra", "ZONE_ADMIN", z7.id, hash);
    mk("zone2.command@" + domain, "Olayinka Adebanjo", "ZONE_ADMIN", z2.id, hash);
    mk("fct.command@" + domain, "Olufemi Adeyemi", "COMMAND_ADMIN", fct.id, hash);
    mk("lagos.command@" + domain, "Babatunde Ogunleye", "COMMAND_ADMIN", lag.id, hash);
    // The former Garki Area Command was synthetic; keep this pilot account scoped to Garki Division.
    mk("garki.area@" + domain, "Chinedu Okafor", "AREA_ADMIN", garki.id, hash);
    mk("ikeja.area@" + domain, "Rasheed Lawal", "AREA_ADMIN", areaF.id, hash);
    mk("fct.control@" + domain, "Aisha Bello", "DISPATCHER", fct.id, hash);
    mk("lagos.control@" + domain, "Temitope Fashola", "DISPATCHER", lag.id, hash);
    AppUser dpo = mk("garki.division@" + domain, "Ibrahim Danladi", "DPO", garki.id, hash);
    mk("wuse.division@" + domain, "Ngozi Eze", "DPO", wuse.id, hash);
    AppUser dpoIkeja = mk("ikeja.division@" + domain, "Kehinde Afolabi", "DPO", ikeja.id, hash);
    mk("garki.patrol@" + domain, "Emeka Nwosu", "UNIT_HEAD", garkiUnit.id, hash);
    mk("audit.fhq@" + domain, "Funmilayo Adebayo", "AUDITOR", fhq.id, hash);

    // {email or null, name, force number, rank, posting, next of kin name, relationship, phone}
    Object[][] officers = {
        {"musa.abubakar@" + domain, "Musa Abubakar", "AP 431207", "Sergeant", garkiUnit, "Hauwa Abubakar", "Spouse", "+234 806 114 2207"},
        {"blessing.okon@" + domain, "Blessing Okon", "AP 452318", "Corporal", garkiUnit, "Effiong Okon", "Father", "+234 813 552 0941"},
        {"tunde.bakare@" + domain, "Tunde Bakare", "AP 467725", "Constable", wuseUnit, "Bisi Bakare", "Mother", "+234 805 330 7718"},
        {"ifeanyi.obi@" + domain, "Ifeanyi Obi", "AP 440912", "Inspector", ikejaUnit, "Chioma Obi", "Spouse", "+234 803 771 4420"},
        {null, "Zainab Usman", "AP 458801", "Sergeant", garkiUnit, "Usman Bala", "Father", "+234 802 641 9932"},
        {null, "Godwin Etim", "AP 449930", "Corporal", wuseUnit, "Grace Etim", "Spouse", "+234 816 225 3301"},
        {null, "Samuel Adewale", "AP 471156", "Constable", ikejaUnit, "Yemisi Adewale", "Sister", "+234 809 448 1176"},
        {null, "Halima Sani", "AP 436648", "ASP", garki, "Sani Lawan", "Spouse", "+234 803 908 5521"}};
    Instant now = Instant.now();
    for (Object[] o : officers) {
      OrgNode unit = (OrgNode) o[4];
      AppUser u = o[0] == null ? null : mk((String) o[0], (String) o[1], "OFFICER", unit.id, hash);
      Personnel p = personnel.findByForceNumber((String) o[2]).orElseGet(() -> {
        Personnel n = new Personnel();
        n.id = UUID.randomUUID(); n.forceNumber = (String) o[2]; n.fullName = (String) o[1]; n.rank = (String) o[3]; n.orgNodeId = unit.id; n.userId = u == null ? null : u.id;
        n.postingRef = "PO/" + unit.code + "/2026";
        n.nextOfKinEnc = crypto.encryptJson(List.of(map("name", o[5], "relationship", o[6], "phone", o[7])));
        return personnel.save(n);
      });
      if (shifts.countFuture(p.id, now) == 0) {
        Shift s = new Shift();
        s.id = UUID.randomUUID(); s.orgNodeId = unit.id; s.personnelId = p.id; s.role = "RESPONDER"; s.startsAt = now.minusSeconds(3600); s.endsAt = now.plusSeconds(11 * 3600);
        s.createdById = unit.path.startsWith(ikeja.path) ? dpoIkeja.id : dpo.id;
        shifts.save(s);
      }
    }
    log.info("Pilot accounts ready (password from SEED_USER_PASSWORD). Set SEED_PILOT_DATA=false once real accounts exist.");
    pilotIncidents.seed(Env.opt("SEED_EMAIL_DOMAIN", "beuden.com.ng"));
  }

  private List<String> csvSetting(String key) {
    String raw = System.getenv(key);
    if (raw == null || raw.isBlank()) return List.of();
    List<String> values = Arrays.stream(raw.split(",", -1)).map(String::trim).toList();
    if (values.stream().anyMatch(String::isEmpty)) abort(key + " contains an empty comma-separated value.");
    return values;
  }

  private String adminName(String email, int configuredCount, String configuredName) {
    if (configuredName != null && !configuredName.isBlank()) return configuredName.trim();
    if (configuredCount == 1) return "Force Headquarters Super Admin";
    String local = email.substring(0, email.indexOf('@')).replaceAll("[._-]+", " ").trim();
    String name = Arrays.stream(local.split("\\s+")).filter(s -> !s.isBlank())
        .map(s -> Character.toUpperCase(s.charAt(0)) + s.substring(1)).collect(java.util.stream.Collectors.joining(" "));
    return name.isBlank() ? "Force Headquarters Super Admin" : name;
  }

  /** Populate the full supplied Plateau directory. Pins stay visibly unverified until field-checked. */
  private void seedPlateauFacilities(OrgNode metro, OrgNode bukuru, OrgNode langtang, OrgNode pankshin) {
    OrgNode metroPending = node("PLT-METRO-PENDING-DIV", "DIVISION", "Other Divisions", metro);
    OrgNode bukuruPending = node("PLT-BUKURU-PENDING-DIV", "DIVISION", "Other Divisions", bukuru);
    metroPending.active = false; nodes.save(metroPending);
    bukuruPending.active = false; nodes.save(bukuruPending);
    OrgNode marit = node("PLT-MARIT-DIV", "DIVISION", "D Division Marit", bukuru);

    Map<String, OrgNode> areas = Map.of("PLT-METRO-AC", metro, "PLT-BUKURU-AC", bukuru,
        "PLT-LANGTANG-AC", langtang, "PLT-PANKSHIN-AC", pankshin);
    List<Map<String, Object>> records = jdbc.queryForList("SELECT source_record_id, facility_name, source_hierarchy_level, latitude, longitude, " +
        "proposed_area_command_code, proposed_division_code, import_status FROM plateau_facility_review ORDER BY source_record_id");
    for (Map<String, Object> r : records) {
      String sourceId = String.valueOf(r.get("source_record_id"));
      String level = String.valueOf(r.get("source_hierarchy_level"));
      String facilityName = String.valueOf(r.get("facility_name"));
      String divisionCode = (String) r.get("proposed_division_code");
      String areaCode = (String) r.get("proposed_area_command_code");
      OrgNode stationNode;

      if ("Area Command".equals(level)) {
        stationNode = areas.getOrDefault(areaCode, metro);
      } else if ("Divisional Headquarters".equals(level) && "7".equals(sourceId)) {
        // The source labels a Marit HQ, but it is absent from the published division list.
        stationNode = marit;
      } else if ("Divisional Headquarters".equals(level) && divisionCode != null) {
        stationNode = nodes.findByCode(divisionCode).orElse(null);
        if (stationNode == null) {
          OrgNode parent = "PLT-BUKURU-AC".equals(areaCode) ? bukuruPending : metroPending;
          stationNode = createPlateauPost(sourceId, facilityName, parent);
        }
      } else {
        OrgNode parent = divisionCode == null ? null : nodes.findByCode(divisionCode).orElse(null);
        if (parent == null) parent = "PLT-BUKURU-AC".equals(areaCode) ? bukuruPending : metroPending;
        stationNode = createPlateauPost(sourceId, facilityName, parent);
      }

      double lat = ((Number) r.get("latitude")).doubleValue();
      double lng = ((Number) r.get("longitude")).doubleValue();
      jdbc.update("INSERT INTO station (id, org_node_id, official_code, name, lat, lng, verified, active, source_record_id) " +
          "VALUES (gen_random_uuid(), ?, ?, ?, ?, ?, false, true, ?) ON CONFLICT (org_node_id) DO UPDATE SET " +
          "official_code = EXCLUDED.official_code, name = EXCLUDED.name, lat = EXCLUDED.lat, lng = EXCLUDED.lng, " +
          "verified = false, active = true, source_record_id = EXCLUDED.source_record_id, updated_at = now()",
          stationNode.id, stationNode.code, "Area Command".equals(level) || "Divisional Headquarters".equals(level) ? stationNode.name : facilityName,
          lat, lng, sourceId);

      boolean possibleDuplicate = Set.of("66", "67", "68", "69", "74", "75", "76", "77", "79", "83", "84").contains(sourceId);
      String status = "Area Command".equals(level) ? "IMPORTED_ACTIVE_AREA_COMMAND"
          : possibleDuplicate ? "IMPORTED_ACTIVE_POSSIBLE_DUPLICATE"
          : "Police Facility".equals(level) ? "IMPORTED_ACTIVE_TYPE_UNCLEAR"
          : (divisionCode == null && !"Divisional Headquarters".equals(level)) ? "IMPORTED_ACTIVE_PARENT_PROVISIONAL"
          : "IMPORTED_ACTIVE_UNVERIFIED";
      jdbc.update("UPDATE plateau_facility_review SET import_status = ? WHERE source_record_id = ?", status, sourceId);
    }
  }

  private OrgNode createPlateauPost(String sourceId, String name, OrgNode parent) {
    return node("PLT-FAC-" + sourceId, "POST", name, parent);
  }

  /** Build the publicly documented FCT division list under clearly provisional council groupings. */
  private Map<String, OrgNode> seedFctHierarchy(OrgNode fct) {
    Map<String, OrgNode> areas = new LinkedHashMap<>();
    for (String[] a : new String[][] {
        {"AMAC", "AMAC grouping"}, {"BWARI", "Bwari grouping"},
        {"GWAGWALADA", "Gwagwalada grouping"}, {"KUJE", "Kuje grouping"},
        {"KWALI", "Kwali grouping"}, {"ABAJI", "Abaji grouping"}
    }) {
      OrgNode area = node("FCT-" + a[0] + "-PROVISIONAL-AC", "AREA_COMMAND", a[1], fct);
      if (area.active) { area.active = false; nodes.save(area); }
      areas.put(a[0], area);
    }

    Map<String, OrgNode> divisions = new LinkedHashMap<>();
    for (String[] d : new String[][] {
        {"MPAPE", "Mpape Division", "BWARI"}, {"GARKI", "Garki Division", "AMAC"}, {"BWARI", "Bwari Division", "BWARI"},
        {"DUTSE", "Dutse Division", "BWARI"}, {"ZUBA", "Zuba Division", "GWAGWALADA"}, {"KARSHI", "Karshi Division", "AMAC"},
        {"JIKWOYI", "Jikwoyi Division", "AMAC"}, {"MAITAMA", "Maitama Division", "AMAC"}, {"LUGBE", "Lugbe Division", "AMAC"},
        {"AIRPORT", "Airport Division", "AMAC"}, {"DURUMI", "Durumi Division", "AMAC"}, {"KARMO", "Karmo Division", "AMAC"},
        {"UTAKO", "Utako Division", "AMAC"}, {"WUYE", "Wuye Division", "AMAC"}, {"GWARINPA", "Gwarinpa Division", "AMAC"},
        {"APO", "Apo Division", "AMAC"}, {"RUBOCHI", "Rubochi Division", "KUJE"}, {"ABAJI", "Abaji Division", "ABAJI"},
        {"CPS", "Central Police Station (CPS)", "AMAC"}, {"NYANYA", "Nyanya Division", "AMAC"}, {"WUSE", "Wuse Division", "AMAC"},
        {"IDDO", "Iddo Division", "AMAC"}, {"MABUSHI", "Mabushi Division", "AMAC"}, {"GWAGWALADA", "Gwagwalada Division", "GWAGWALADA"},
        {"LIFE-CAMP", "Life Camp Division", "AMAC"}, {"KWALI", "Kwali Division", "KWALI"}, {"ASOKORO", "Asokoro Division", "AMAC"},
        {"SARS", "FCT SARS", "AMAC"}
    }) {
      String code = "FCT-DIV-" + d[0];
      OrgNode division = node(code, "DIVISION", d[1], areas.get(d[2]));
      if (("SARS".equals(d[0]) || "MPAPE".equals(d[0])) && division.active) { division.active = false; nodes.save(division); }
      divisions.put(code, division);
    }
    for (String[] extra : new String[][] {
        {"FCT-DIV-GARKI-1", "Garki 1 Division", "AMAC"},
        {"FCT-DIV-GAMES-VILLAGE", "Games Village Police Station, Kaura", "AMAC"},
        {"FCT-DIV-BYAZHIN", "Byazhin Division", "BWARI"},
        {"FCT-DIV-KABUSA", "Kabusa Division", "AMAC"},
        {"FCT-DIV-GWAGWA", "Gwagwa Division", "AMAC"}, {"FCT-DIV-GALADIMA", "Galadima Division", "AMAC"},
        {"FCT-DIV-GALDIMAWA", "Galdimawa Division", "AMAC"}, {"FCT-DIV-DAWAKI", "Dawaki Division", "AMAC"},
        {"FCT-DIV-KUBWA", "Kubwa Division", "BWARI"}, {"FCT-DIV-RIVER-PARK", "River Park Division", "AMAC"},
        {"FCT-DIV-APO-LEG-QUARTERS", "Apo Legislative Quarters", "AMAC"},
        {"FCT-DIV-TUKASHARE", "Tukashare", "AMAC"},
        {"FCT-DIV-SABURI", "Saburi", "AMAC"},
        {"FCT-DIV-BAKO", "Bako", "KWALI"},
        {"FCT-DIV-YABA", "Yaba", "ABAJI"},
        {"FCT-DIV-GIRI", "Giri", "GWAGWALADA"},
        {"FCT-DIV-USHAFA", "Ushafa", "BWARI"}
    }) {
      OrgNode extraNode = node(extra[0], "DIVISION", extra[1], areas.get(extra[2]));
      if (extra[0].matches("FCT-DIV-(TUKASHARE|SABURI|BAKO|YABA|GIRI|USHAFA)") && extraNode.active) {
        extraNode.active = false; nodes.save(extraNode);
      }
      divisions.put(extra[0], extraNode);
    }

    // Retire the earlier synthetic two-command pilot tree. Historical rows remain available but inactive.
    jdbc.update("UPDATE org_node SET active = false, name = 'Retired pilot — ' || name, updated_at = now() " +
        "WHERE code IN ('FCT-GARKI-AC','FCT-WUSE-AC','FCT-GARKI-DIV','FCT-ASOKORO-DIV','FCT-WUSE-DIV','FCT-MAITAMA-DIV','FCT-UTAKO-DIV','FCT-AREA11-PP','FCT-WUSEMKT-PP','FCT-GARKI-PATROL','FCT-WUSE-PATROL') " +
        "AND active = true AND name NOT LIKE 'Retired pilot — %'");
    return divisions;
  }

  /** Import only records with a published facility pin; keep every imported pin unverified. */
  private void seedFctFacilities(Map<String, OrgNode> divisions) {
    List<Map<String, Object>> records = jdbc.queryForList("SELECT source_record_id, facility_name, source_hierarchy_level, latitude, longitude, proposed_division_code, address, import_status " +
        "FROM fct_facility_source WHERE latitude IS NOT NULL AND longitude IS NOT NULL ORDER BY source_record_id");
    for (Map<String, Object> r : records) {
      String sourceId = String.valueOf(r.get("source_record_id"));
      String code = (String) r.get("proposed_division_code");
      OrgNode parent = divisions.get(code);
      if (parent == null) continue;
      String level = String.valueOf(r.get("source_hierarchy_level"));
      OrgNode stationNode = ("Divisional Headquarters".equals(level) || "Police Station".equals(level)) ? parent
          : node("FCT-MAP-" + sourceId.replaceAll("[^A-Z0-9]+", "-"), "POST", String.valueOf(r.get("facility_name")), parent);
      double lat = ((Number) r.get("latitude")).doubleValue();
      double lng = ((Number) r.get("longitude")).doubleValue();
      jdbc.update("INSERT INTO station (id, org_node_id, official_code, name, lat, lng, verified, active, fct_source_record_id, address) " +
          "VALUES (gen_random_uuid(), ?, ?, ?, ?, ?, false, true, ?, ?) ON CONFLICT (org_node_id) DO UPDATE SET " +
          "name = EXCLUDED.name, lat = EXCLUDED.lat, lng = EXCLUDED.lng, verified = false, active = true, " +
          "fct_source_record_id = EXCLUDED.fct_source_record_id, address = EXCLUDED.address, duty_phone = NULL, aor = NULL, updated_at = now()",
          stationNode.id, stationNode.code, String.valueOf(r.get("facility_name")), lat, lng, sourceId, r.get("address"));
    }
    log.info("Seeded {} sourced FCT map pins; all remain GPS-unverified and excluded from dispatch until checked.", records.size());
  }

  private AppUser mk(String email, String name, String role, UUID scope, String hash) {
    return users.findByEmail(email).orElseGet(() -> {
      AppUser u = new AppUser();
      u.id = UUID.randomUUID(); u.email = email; u.fullName = name; u.role = role; u.scopeNodeId = scope; u.passwordHash = hash;
      return users.save(u);
    });
  }

  private static void abort(String why) {
    log.error("ABORT: {}", why);
    System.exit(1);
  }
}
