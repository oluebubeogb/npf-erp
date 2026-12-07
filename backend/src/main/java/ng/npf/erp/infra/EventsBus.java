package ng.npf.erp.infra;

import ng.npf.erp.common.Crypto;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.util.*;

/** Redis pub/sub so both the API and the escalation worker can push live updates to dashboards. */
@Component
public class EventsBus {
  public static final String CHANNEL = "npf:events";
  private static final Logger log = LoggerFactory.getLogger("EventsBus");
  private final StringRedisTemplate redis;
  public EventsBus(StringRedisTemplate redis) { this.redis = redis; }

  /** scopePath: deliver to sockets whose scope covers it; userIds: direct; broadcast: everyone. */
  public void emit(String type, String scopePath, Collection<UUID> userIds, boolean broadcast, Object data) {
    Map<String, Object> e = new LinkedHashMap<>();
    e.put("type", type);
    if (scopePath != null) e.put("scopePath", scopePath);
    if (userIds != null && !userIds.isEmpty()) e.put("userIds", userIds.stream().map(UUID::toString).toList());
    if (broadcast) e.put("broadcast", true);
    e.put("data", data);
    try { redis.convertAndSend(CHANNEL, Crypto.json(e)); } catch (Exception ex) { log.warn("publish failed: {}", ex.getMessage()); }
  }
  public void toScope(String type, String scopePath, Object data) { emit(type, scopePath, null, false, data); }
  public void toUsers(String type, Collection<UUID> userIds, Object data) { if (!userIds.isEmpty()) emit(type, null, userIds, false, data); }
}
