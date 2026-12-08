package ng.npf.erp.web;

import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import ng.npf.erp.common.AuthUser;
import ng.npf.erp.common.Crypto;
import ng.npf.erp.service.AuditService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.sql.Timestamp;
import java.util.*;

import static ng.npf.erp.service.Notifier.map;

/** Read-only. There is intentionally no update or delete route for audit events. */
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@RestController
@RequestMapping("/audit")
public class AuditController {
  private final JdbcTemplate jdbc; private final AuditService audit;
  public AuditController(JdbcTemplate jdbc, AuditService audit) { this.jdbc = jdbc; this.audit = audit; }

  @GetMapping
  public List<Map<String, Object>> list(@AuthenticationPrincipal AuthUser u, @RequestParam(required = false) String action, @RequestParam(required = false) UUID actorId,
                                        @RequestParam(required = false) String flagged, @RequestParam(required = false) String before, @RequestParam(required = false) String take) {
    u.require("SUPER_ADMIN", "AUDITOR", "ZONE_ADMIN", "COMMAND_ADMIN", "AREA_ADMIN", "DPO");
    StringBuilder sql = new StringBuilder("SELECT id::text AS id, at, actor_id AS \"actorId\", actor_role AS \"actorRole\", action, target_type AS \"targetType\", target_id AS \"targetId\", " +
        "scope_path AS \"scopePath\", reason, ip, device_id AS \"deviceId\", flagged, data::text AS data, prev_hash AS \"prevHash\", hash FROM audit_event WHERE true");
    List<Object> args = new ArrayList<>();
    // Super Admin and Auditor see the whole trail (oversight); commanders see their branch only.
    if (!u.is("SUPER_ADMIN", "AUDITOR")) { sql.append(" AND scope_path LIKE ?"); args.add(u.scopePath() + "%"); }
    if (action != null && !action.isEmpty()) { sql.append(" AND action LIKE ?"); args.add(action.replace("%", "").replace("_", "\\_") + "%"); }
    if (actorId != null) { sql.append(" AND actor_id = ?"); args.add(actorId); }
    if ("true".equals(flagged)) sql.append(" AND flagged");
    if (before != null && before.matches("^\\d{1,18}$")) { sql.append(" AND id < ?"); args.add(Long.parseLong(before)); }
    int n = 100;
    try { if (take != null) n = Integer.parseInt(take); } catch (NumberFormatException ignored) {}
    n = Math.min(Math.max(n, 1), 500);
    sql.append(" ORDER BY id DESC LIMIT ").append(n);
    List<Map<String, Object>> rows = jdbc.queryForList(sql.toString(), args.toArray());
    Set<UUID> actorIds = new HashSet<>();
    for (Map<String, Object> r : rows) {
      if (r.get("actorId") != null) actorIds.add((UUID) r.get("actorId"));
      Object d = r.get("data"); r.put("data", d == null ? null : Crypto.parseMap((String) d));
      if (r.get("at") instanceof Timestamp t) r.put("at", t.toInstant());
    }
    Map<UUID, Map<String, Object>> actors = new HashMap<>();
    if (!actorIds.isEmpty()) {
      String in = String.join(",", Collections.nCopies(actorIds.size(), "?"));
      jdbc.queryForList("SELECT id, full_name, email FROM app_user WHERE id IN (" + in + ")", actorIds.toArray())
          .forEach(a -> actors.put((UUID) a.get("id"), map("id", a.get("id"), "fullName", a.get("full_name"), "email", a.get("email"))));
    }
    for (Map<String, Object> r : rows) r.put("actor", r.get("actorId") == null ? null : actors.get((UUID) r.get("actorId")));
    return rows;
  }

  @GetMapping("/verify")
  public Map<String, Object> verify(@AuthenticationPrincipal AuthUser u) {
    u.require("SUPER_ADMIN", "AUDITOR");
    return audit.verify();
  }
}
