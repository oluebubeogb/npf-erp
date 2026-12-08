package ng.npf.erp.web;

import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import ng.npf.erp.common.AuthUser;
import ng.npf.erp.common.Crypto;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.sql.Timestamp;
import java.util.*;

import static ng.npf.erp.service.Notifier.map;

@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@RestController
@RequestMapping("/notifications")
public class NotificationsController {
  private final JdbcTemplate jdbc;
  public NotificationsController(JdbcTemplate jdbc) { this.jdbc = jdbc; }

  @GetMapping
  public List<Map<String, Object>> list(@AuthenticationPrincipal AuthUser u) {
    List<Map<String, Object>> rows = jdbc.queryForList("SELECT id, user_id AS \"userId\", type, title, body, data::text AS data, read_at AS \"readAt\", created_at AS \"createdAt\" " +
        "FROM notification WHERE user_id = ? ORDER BY created_at DESC LIMIT 50", u.id());
    for (Map<String, Object> r : rows) {
      Object d = r.get("data"); r.put("data", d == null ? null : Crypto.parseMap((String) d));
      for (String k : List.of("readAt", "createdAt")) if (r.get(k) instanceof Timestamp t) r.put(k, t.toInstant());
    }
    return rows;
  }
  @PostMapping("/{id}/read")
  public Map<String, Object> read(@AuthenticationPrincipal AuthUser u, @PathVariable UUID id) {
    jdbc.update("UPDATE notification SET read_at = now() WHERE id = ? AND user_id = ? AND read_at IS NULL", id, u.id());
    return map("ok", true);
  }
  @PostMapping("/read-all")
  public Map<String, Object> readAll(@AuthenticationPrincipal AuthUser u) {
    jdbc.update("UPDATE notification SET read_at = now() WHERE user_id = ? AND read_at IS NULL", u.id());
    return map("ok", true);
  }
}
