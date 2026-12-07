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
 * - Sample hierarchy, stations and default escalation rules if missing (illustrative, NOT verified NPF data).
 * - First SUPER_ADMIN from SUPER_ADMIN_EMAIL / SUPER_ADMIN_PASSWORD (never hardcoded). If no Super Admin exists and
 *   those are not set, start-up aborts. Existing accounts are never modified.
 * - Demo users only when SEED_DEMO_DATA=true, with DEMO_PASSWORD.
 */
@Component
@Order(1)
@ConditionalOnProperty(name = "NPF_ROLE", havingValue = "api", matchIfMissing = true)
public class SeedRunner implements ApplicationRunner {
  private static final Logger log = LoggerFactory.getLogger("Seed");
  private final OrgNodeRepo nodes; private final StationRepo stations; private final UserRepo users; private final PersonnelRepo personnel; private final ShiftRepo shifts;
  private final RuleRepo rules; private final PlatformService platform; private final AuditService audit; private final PasswordEncoder encoder; private final Crypto crypto;
  private final JdbcTemplate jdbc; private final Env env;

  public SeedRunner(OrgNodeRepo nodes, StationRepo stations, UserRepo users, PersonnelRepo personnel, ShiftRepo shifts, RuleRepo rules, PlatformService platform,
                    AuditService audit, PasswordEncoder encoder, Crypto crypto, JdbcTemplate jdbc, Env env) {
    this.nodes = nodes; this.stations = stations; this.users = users; this.personnel = personnel; this.shifts = shifts; this.rules = rules; this.platform = platform;
    this.audit = audit; this.encoder = encoder; this.crypto = crypto; this.jdbc = jdbc; this.env = env;
  }

  private OrgNode node(String code, String type, String name, OrgNode parent) {
    return nodes.findByCode(code).orElseGet(() -> {
      OrgNode n = new OrgNode();
      n.id = UUID.randomUUID(); n.code = code; n.type = type; n.name = name; n.parentId = parent == null ? null : parent.id;
      n.path = (parent == null ? "/" : parent.path) + n.id + "/"; n.depth = parent == null ? 0 : parent.depth + 1;
      return nodes.save(n);
    });
  }

  private OrgNode station(String code, String type, String name, OrgNode parent, double lat, double lng, double[] box) {
    OrgNode n = node(code, type, name, parent);
    if (stations.findByOrgNodeId(n.id).isEmpty()) {
      Station s = new Station();
      s.id = UUID.randomUUID(); s.orgNodeId = n.id; s.officialCode = code; s.name = name; s.lat = lat; s.lng = lng; s.address = "Sample address - verify on site";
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
    OrgNode fhq = node("FHQ", "FORCE_HQ", "Force Headquarters", null);
    OrgNode zone = node("Z7", "ZONE", "Zone 7 (sample)", fhq);
    node("Z2", "ZONE", "Zone 2 (sample)", fhq);
    OrgNode fct = node("FCT", "FCT_COMMAND", "FCT Command", zone);
    OrgNode area = node("FCT-GARKI-AC", "AREA_COMMAND", "Garki Area Command (sample)", fct);
    OrgNode garki = station("FCT-GARKI-DIV", "DIVISION", "Garki Division", area, 9.0330, 7.4890, new double[]{9.020, 7.475, 9.050, 7.505});
    OrgNode wuse = station("FCT-WUSE-DIV", "DIVISION", "Wuse Division", area, 9.0700, 7.4790, new double[]{9.055, 7.460, 9.085, 7.495});
    station("FCT-AREA11-PP", "POST", "Area 11 Police Post", garki, 9.0430, 7.5010, null);
    station("FCT-WUSEMKT-PP", "POST", "Wuse Market Police Post", wuse, 9.0610, 7.4670, null);
    OrgNode garkiUnit = node("FCT-GARKI-PATROL", "UNIT", "Garki Patrol Unit", garki);
    OrgNode wuseUnit = node("FCT-WUSE-PATROL", "UNIT", "Wuse Patrol Unit", wuse);
    node("PMF", "SPECIAL_FORMATION", "Police Mobile Force (sample)", fhq);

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
      u.id = UUID.randomUUID(); u.email = email; u.fullName = "Platform Super Admin"; u.role = "SUPER_ADMIN"; u.scopeNodeId = fhq.id; u.passwordHash = encoder.encode(password);
      users.save(u);
      audit.record(new AuditService.Entry("seed.super_admin_created").target("User", u.id).data("email", email));
      log.info("Super Admin created: {} (two-step login enrolment on first sign-in)", email);
    } else log.info("Super Admin exists - not modified");

    if ("true".equalsIgnoreCase(System.getenv("SEED_DEMO_DATA"))) {
      String demoPw = System.getenv("DEMO_PASSWORD");
      if (demoPw == null || demoPw.length() < 12) { log.error("SEED_DEMO_DATA=true needs DEMO_PASSWORD (min 12 chars); skipping demo users"); return; }
      String hash = encoder.encode(demoPw);
      mk("zone.admin@demo.npf.example", "Demo Zone Admin", "ZONE_ADMIN", zone.id, hash);
      mk("command.admin@demo.npf.example", "Demo FCT Command Admin", "COMMAND_ADMIN", fct.id, hash);
      mk("area.admin@demo.npf.example", "Demo Area Commander", "AREA_ADMIN", area.id, hash);
      mk("dispatcher@demo.npf.example", "Demo Control Room Dispatcher", "DISPATCHER", fct.id, hash);
      AppUser dpo = mk("dpo.garki@demo.npf.example", "Demo DPO Garki", "DPO", garki.id, hash);
      mk("dpo.wuse@demo.npf.example", "Demo DPO Wuse", "DPO", wuse.id, hash);
      mk("unithead.garki@demo.npf.example", "Demo Unit Head Garki", "UNIT_HEAD", garkiUnit.id, hash);
      mk("auditor@demo.npf.example", "Demo Auditor", "AUDITOR", fhq.id, hash);
      Object[][] officers = {
          {"officer1@demo.npf.example", "Demo Officer One", "DEMO-0001", "Sergeant", garkiUnit},
          {"officer2@demo.npf.example", "Demo Officer Two", "DEMO-0002", "Corporal", garkiUnit},
          {"officer3@demo.npf.example", "Demo Officer Three", "DEMO-0003", "Constable", wuseUnit}};
      Instant now = Instant.now();
      for (Object[] o : officers) {
        OrgNode unit = (OrgNode) o[4];
        AppUser u = mk((String) o[0], (String) o[1], "OFFICER", unit.id, hash);
        Personnel p = personnel.findByForceNumber((String) o[2]).orElseGet(() -> {
          Personnel n = new Personnel();
          n.id = UUID.randomUUID(); n.forceNumber = (String) o[2]; n.fullName = (String) o[1]; n.rank = (String) o[3]; n.orgNodeId = unit.id; n.userId = u.id;
          n.postingRef = "DEMO-POSTING"; n.nextOfKinEnc = crypto.encryptJson(List.of(map("name", "Demo Relative", "relationship", "Spouse", "phone", "+2340000000000")));
          return personnel.save(n);
        });
        if (shifts.countFuture(p.id, now) == 0) {
          Shift s = new Shift();
          s.id = UUID.randomUUID(); s.orgNodeId = unit.id; s.personnelId = p.id; s.role = "RESPONDER"; s.startsAt = now.minusSeconds(3600); s.endsAt = now.plusSeconds(11 * 3600);
          s.createdById = dpo.id;
          shifts.save(s);
        }
      }
      log.info("Demo users ready (password from DEMO_PASSWORD). Disable SEED_DEMO_DATA in production.");
    }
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
