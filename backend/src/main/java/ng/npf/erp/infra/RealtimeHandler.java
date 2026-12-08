package ng.npf.erp.infra;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import ng.npf.erp.common.AuthUser;
import ng.npf.erp.common.Crypto;
import ng.npf.erp.common.Env;
import ng.npf.erp.security.AuthFilter;
import ng.npf.erp.service.ScopeService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.data.redis.connection.Message;
import org.springframework.data.redis.connection.MessageListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.*;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;
import org.springframework.web.socket.handler.TextWebSocketHandler;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

import static ng.npf.erp.service.Notifier.map;

/**
 * Live dashboard updates over a native WebSocket at /ws.
 * Protocol: client sends {"type":"auth","token":"<access JWT>","deviceId":"..."} within 10 s;
 * server replies {"type":"ready"} or {"type":"auth_error"} (then closes). Server pushes {"type","data"}
 * messages and {"type":"ping"} every 30 s. Events arrive from the API and the worker via Redis pub/sub.
 */
@Component
@ConditionalOnProperty(name = "NPF_ROLE", havingValue = "api", matchIfMissing = true)
public class RealtimeHandler extends TextWebSocketHandler implements MessageListener {
  private static final Logger log = LoggerFactory.getLogger("Realtime");
  private final AuthFilter auth; private final ScopeService scope; private final Env env;
  private final ObjectMapper om = new ObjectMapper();
  private final Map<String, WebSocketSession> sockets = new ConcurrentHashMap<>();
  private final Map<String, AuthUser> users = new ConcurrentHashMap<>();
  private final Map<String, Instant> opened = new ConcurrentHashMap<>();

  public RealtimeHandler(AuthFilter auth, ScopeService scope, Env env) { this.auth = auth; this.scope = scope; this.env = env; }

  /** Hard cap on open sockets per instance (each holds up to a 256 KB send buffer). Env WS_MAX_CONNECTIONS. */
  private static final int MAX_SOCKETS = Integer.parseInt(System.getenv().getOrDefault("WS_MAX_CONNECTIONS", "10000"));

  @Override public void afterConnectionEstablished(WebSocketSession s) {
    if (sockets.size() >= MAX_SOCKETS) { try { s.close(CloseStatus.SERVICE_OVERLOAD); } catch (Exception ignored) {} return; }
    s.setTextMessageSizeLimit(16 * 1024);
    sockets.put(s.getId(), new ConcurrentWebSocketSessionDecorator(s, 5000, 256 * 1024));
    opened.put(s.getId(), Instant.now());
  }

  @Override public void afterConnectionClosed(WebSocketSession s, CloseStatus status) {
    sockets.remove(s.getId()); users.remove(s.getId()); opened.remove(s.getId());
  }

  @Override protected void handleTextMessage(WebSocketSession raw, TextMessage msg) {
    WebSocketSession s = sockets.get(raw.getId());
    if (s == null) return;
    try {
      JsonNode n = om.readTree(msg.getPayload());
      String type = n.path("type").asText();
      if ("auth".equals(type)) {
        String[] why = new String[1];
        Optional<AuthUser> u = auth.resolve(n.path("token").asText(""), n.path("deviceId").asText(null), null, why);
        if (u.isEmpty()) { send(s, "auth_error", map("message", "Not authorised")); s.close(CloseStatus.POLICY_VIOLATION); return; }
        users.put(s.getId(), u.get());
        send(s, "ready", map("ok", true));
      } else if ("ping".equals(type)) send(s, "pong", null);
    } catch (Exception e) {
      try { s.close(CloseStatus.BAD_DATA); } catch (Exception ignored) {}
    }
  }

  private void send(WebSocketSession s, String type, Object data) {
    try { if (s.isOpen()) s.sendMessage(new TextMessage(Crypto.json(map("type", type, "data", data)))); }
    catch (Exception e) { log.debug("send failed: {}", e.getMessage()); }
  }

  /** Keep-alive through proxies, and drop sockets that never authenticated. */
  @Scheduled(fixedDelay = 30000, initialDelay = 30000)
  public void heartbeat() {
    Instant cutoff = Instant.now().minusSeconds(10);
    for (WebSocketSession s : sockets.values()) {
      if (!users.containsKey(s.getId())) {
        if (opened.getOrDefault(s.getId(), Instant.now()).isBefore(cutoff)) try { s.close(CloseStatus.POLICY_VIOLATION); } catch (Exception ignored) {}
      } else send(s, "ping", null);
    }
  }

  /** Redis pub/sub message from EventsBus. */
  @Override @SuppressWarnings("unchecked")
  public void onMessage(Message message, byte[] pattern) {
    Map<String, Object> evt;
    try { evt = Crypto.parseMap(new String(message.getBody(), StandardCharsets.UTF_8)); } catch (Exception e) { return; }
    String type = (String) evt.get("type");
    Object data = evt.get("data");
    if (Boolean.TRUE.equals(evt.get("broadcast"))) for (var e : users.entrySet()) send(sockets.get(e.getKey()), type, data);
    List<String> userIds = (List<String>) evt.get("userIds");
    if (userIds != null && !userIds.isEmpty()) {
      List<String> sessionIds = data instanceof Map<?, ?> m && m.get("sessionIds") instanceof List<?> l ? (List<String>) l : null;
      for (var e : users.entrySet()) {
        AuthUser u = e.getValue();
        if (!userIds.contains(u.id().toString())) continue;
        WebSocketSession s = sockets.get(e.getKey());
        if (s == null) continue;
        send(s, type, data);
        // drop sockets bound to revoked sessions
        if ("session.revoked".equals(type) && (sessionIds == null || sessionIds.contains(u.sessionId().toString()))) {
          users.remove(e.getKey());
          try { s.close(CloseStatus.POLICY_VIOLATION); } catch (Exception ignored) {}
        }
      }
    }
    String scopePath = (String) evt.get("scopePath");
    if (scopePath != null) {
      Map<UUID, Boolean> cache = new HashMap<>();
      for (var e : users.entrySet()) {
        AuthUser u = e.getValue();
        boolean ok = cache.computeIfAbsent(u.id(), k -> scope.covers(scope.accessFor(u.id(), u.role(), u.scopePath()), scopePath));
        if (ok) send(sockets.get(e.getKey()), type, data);
      }
    }
  }
}
