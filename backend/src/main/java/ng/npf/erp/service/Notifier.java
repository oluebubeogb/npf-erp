package ng.npf.erp.service;

import ng.npf.erp.common.Crypto;
import ng.npf.erp.infra.EventsBus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.*;

/** Persists in-app notifications and pushes them live. Also writes the append-only incident timeline. */
@Service
public class Notifier {
  private final JdbcTemplate jdbc;
  private final EventsBus bus;
  public Notifier(JdbcTemplate jdbc, EventsBus bus) { this.jdbc = jdbc; this.bus = bus; }

  public void notify(Collection<UUID> userIds, String type, String title, String body, Map<String, Object> data, Map<String, Object> live) {
    if (userIds.isEmpty()) return;
    for (UUID u : userIds) {
      jdbc.update("INSERT INTO notification(id, user_id, type, title, body, data) VALUES (?, ?, ?, ?, ?, ?::jsonb)",
          UUID.randomUUID(), u, type, title, body, data == null ? null : Crypto.json(data));
    }
    bus.toUsers("notification", userIds, live);
  }

  public void event(UUID incidentId, String type, UUID actorId, Map<String, Object> data) {
    jdbc.update("INSERT INTO incident_event(incident_id, type, actor_id, data) VALUES (?, ?, ?, ?::jsonb)",
        incidentId, type, actorId, data == null ? null : Crypto.json(data));
  }

  public static Map<String, Object> map(Object... kv) {
    Map<String, Object> m = new LinkedHashMap<>();
    for (int i = 0; i + 1 < kv.length; i += 2) m.put((String) kv[i], kv[i + 1]);
    return m;
  }
}
