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
 * - First SUPER_ADMIN from SUPER_ADMIN_EMAIL / SUPER_ADMIN_PASSWORD (never hardcoded). If no Super Admin exists and
 *   those are not set, start-up aborts. Existing accounts are never modified.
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
    OrgNode fct = node("FCT", "FCT_COMMAND", "FCT Police Command", z7);
    node("NIG", "STATE_COMMAND", "Niger State Police Command", z7);
    node("KAD", "STATE_COMMAND", "Kaduna State Police Command", z7);
    OrgNode lag = node("LAG", "STATE_COMMAND", "Lagos State Police Command", z2);
    node("OGN", "STATE_COMMAND", "Ogun State Police Command", z2);

    OrgNode garkiAc = node("FCT-GARKI-AC", "AREA_COMMAND", "Garki Area Command", fct);
    OrgNode wuseAc = node("FCT-WUSE-AC", "AREA_COMMAND", "Wuse Area Command", fct);
    OrgNode garki = station("FCT-GARKI-DIV", "DIVISION", "Garki Division", garkiAc, 9.0330, 7.4890, new double[]{9.020, 7.475, 9.050, 7.505}, "Ahmadu Bello Way, Garki Area 1, Abuja", "+234 803 200 0101");
    station("FCT-ASOKORO-DIV", "DIVISION", "Asokoro Division", garkiAc, 9.0450, 7.5250, new double[]{9.030, 7.508, 9.060, 7.545}, "Yakubu Gowon Crescent, Asokoro, Abuja", "+234 803 200 0102");
    OrgNode wuse = station("FCT-WUSE-DIV", "DIVISION", "Wuse Division", wuseAc, 9.0700, 7.4790, new double[]{9.055, 7.460, 9.085, 7.495}, "Aminu Kano Crescent, Wuse 2, Abuja", "+234 803 200 0103");
    station("FCT-MAITAMA-DIV", "DIVISION", "Maitama Division", wuseAc, 9.0880, 7.4930, new double[]{9.085, 7.478, 9.105, 7.512}, "Gana Street, Maitama, Abuja", "+234 803 200 0104");
    station("FCT-UTAKO-DIV", "DIVISION", "Utako Division", wuseAc, 9.0650, 7.4430, new double[]{9.050, 7.425, 9.075, 7.460}, "Obafemi Awolowo Way, Utako, Abuja", "+234 803 200 0105");
    station("FCT-AREA11-PP", "POST", "Area 11 Police Post", garki, 9.0430, 7.5010, null, "Area 11, Garki, Abuja", null);
    station("FCT-WUSEMKT-PP", "POST", "Wuse Market Police Post", wuse, 9.0610, 7.4670, null, "Wuse Market, Zone 5, Abuja", null);
    OrgNode garkiUnit = node("FCT-GARKI-PATROL", "UNIT", "Garki Patrol Unit", garki);
    OrgNode wuseUnit = node("FCT-WUSE-PATROL", "UNIT", "Wuse Patrol Unit", wuse);

    OrgNode areaF = node("LAG-AREAF-AC", "AREA_COMMAND", "Area F Command, Ikeja", lag);
    OrgNode areaA = node("LAG-AREAA-AC", "AREA_COMMAND", "Area A Command, Lagos Island", lag);
    OrgNode ikeja = station("LAG-IKEJA-DIV", "DIVISION", "Ikeja Division", areaF, 6.6018, 3.3515, new double[]{6.590, 3.335, 6.612, 3.362}, "Obafemi Awolowo Way, Ikeja, Lagos", "+234 803 200 0201");
    station("LAG-ALAUSA-DIV", "DIVISION", "Alausa Division", areaF, 6.6160, 3.3590, new double[]{6.612, 3.350, 6.625, 3.370}, "Alausa Secretariat Road, Ikeja, Lagos", "+234 803 200 0202");
    station("LAG-OREGUN-DIV", "DIVISION", "Oregun Division", areaF, 6.6090, 3.3720, new double[]{6.600, 3.364, 6.618, 3.382}, "Kudirat Abiola Way, Oregun, Lagos", "+234 803 200 0203");
    station("LAG-LIONBLD-DIV", "DIVISION", "Lion Building Division", areaA, 6.4520, 3.3960, new double[]{6.444, 3.388, 6.459, 3.404}, "Obalende Road, Lagos Island", "+234 803 200 0204");
    station("LAG-EBUTEERO-DIV", "DIVISION", "Ebute Ero Division", areaA, 6.4600, 3.3850, new double[]{6.455, 3.378, 6.466, 3.392}, "Ebute Ero Market Road, Lagos Island", "+234 803 200 0205");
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

    String email = Optional.ofNullable(System.getenv("SUPER_ADMIN_EMAIL")).map(s -> s.trim().toLowerCase()).filter(s -> !s.isEmpty()).orElse(null);
    String password = System.getenv("SUPER_ADMIN_PASSWORD");
    if (!users.existsByRole("SUPER_ADMIN")) {
      if (email == null || password == null || password.isEmpty()) abort("no Super Admin exists and SUPER_ADMIN_EMAIL / SUPER_ADMIN_PASSWORD are not set.");
      if (password.length() < 12) abort("SUPER_ADMIN_PASSWORD must be at least 12 characters.");
      AppUser u = new AppUser();
      u.id = UUID.randomUUID(); u.email = email; u.fullName = Env.opt("SUPER_ADMIN_NAME", "Force Headquarters Super Admin"); u.role = "SUPER_ADMIN"; u.scopeNodeId = fhq.id; u.passwordHash = encoder.encode(password);
      users.save(u);
      audit.record(new AuditService.Entry("seed.super_admin_created").target("User", u.id).data("email", email));
      log.info("Super Admin created: {} (two-step login enrolment on first sign-in)", email);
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
    mk("garki.area@" + domain, "Chinedu Okafor", "AREA_ADMIN", garkiAc.id, hash);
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
