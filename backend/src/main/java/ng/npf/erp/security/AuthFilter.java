package ng.npf.erp.security;

import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.jsonwebtoken.Claims;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import ng.npf.erp.common.AuthUser;
import ng.npf.erp.common.ClientIp;
import ng.npf.erp.common.Env;
import ng.npf.erp.common.ErrorHandler;
import ng.npf.erp.domain.Domain.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Verifies the access JWT, then checks the bound device session is still live (so a one-device
 * revocation or forced logout takes effect immediately) and that X-Device-Id matches the device the
 * session was issued to. Applies the auditor read-only rule.
 */
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@Component
public class AuthFilter extends OncePerRequestFilter {
  private final JwtService jwt; private final SessionRepo sessions; private final UserRepo users; private final OrgNodeRepo nodes; private final Env env;
  private final ObjectMapper om = new ObjectMapper();

  public AuthFilter(JwtService jwt, SessionRepo sessions, UserRepo users, OrgNodeRepo nodes, Env env) {
    this.jwt = jwt; this.sessions = sessions; this.users = users; this.nodes = nodes; this.env = env;
  }

  /** Unit members work at their station's level (a unit sits inside a station). */
  public static String effectiveScopePath(OrgNode node, OrgNodeRepo nodes) {
    if ("UNIT".equals(node.type) && node.parentId != null) return nodes.findById(node.parentId).map(p -> p.path).orElse(node.path);
    return node.path;
  }

  /** Resolves a token + device into an AuthUser, or empty with a reason. Shared with the WebSocket handler. */
  public Optional<AuthUser> resolve(String token, String deviceId, String ip, String[] why) {
    Optional<Claims> c = jwt.verify(token);
    if (c.isEmpty() || !"access".equals(c.get().get("typ"))) { why[0] = "Session expired"; return Optional.empty(); }
    if (deviceId == null || !deviceId.equals(c.get().get("did"))) { why[0] = "Device mismatch"; return Optional.empty(); }
    DeviceSession s = sessions.findById(UUID.fromString((String) c.get().get("sid"))).orElse(null);
    if (s == null || s.revokedAt != null || s.expiresAt.isBefore(Instant.now()) || !s.userId.toString().equals(c.get().getSubject())) { why[0] = "Session ended"; return Optional.empty(); }
    AppUser u = users.findById(s.userId).orElse(null);
    if (u == null || !u.active) { why[0] = "Account disabled"; return Optional.empty(); }
    OrgNode node = nodes.findById(u.scopeNodeId).orElseThrow();
    if (s.lastSeenAt.isBefore(Instant.now().minusSeconds(60))) { s.lastSeenAt = Instant.now(); sessions.save(s); }
    return Optional.of(new AuthUser(u.id, u.email, u.fullName, u.role, u.scopeNodeId, effectiveScopePath(node, nodes), s.id, deviceId, ip));
  }

  @Override
  protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain) throws ServletException, IOException {
    String auth = req.getHeader("Authorization");
    if (auth == null || !auth.startsWith("Bearer ")) { chain.doFilter(req, res); return; }
    String[] why = new String[1];
    Optional<AuthUser> u = resolve(auth.substring(7), ClientIp.deviceId(req), ClientIp.of(req, env.trustProxyHops), why);
    if (u.isEmpty()) {
      if (isPublic(req)) { chain.doFilter(req, res); return; }
      write(res, HttpStatus.UNAUTHORIZED, why[0]); return;
    }
    String path = req.getRequestURI();
    if (u.get().is("AUDITOR") && !"GET".equals(req.getMethod()) && !path.startsWith("/auth/") && !path.matches("^/platform/zone-sessions/[^/]+/review$")) {
      write(res, HttpStatus.FORBIDDEN, "Auditor access is read-only"); return;
    }
    var token = new UsernamePasswordAuthenticationToken(u.get(), null, List.of(new SimpleGrantedAuthority("ROLE_" + u.get().role())));
    SecurityContextHolder.getContext().setAuthentication(token);
    chain.doFilter(req, res);
  }

  static boolean isPublic(HttpServletRequest req) {
    String p = req.getRequestURI();
    return p.equals("/auth/login") || p.startsWith("/auth/totp/") || p.equals("/auth/refresh") || p.equals("/health") || p.startsWith("/actuator/health") || p.equals("/ws") || p.equals("/integrations/v1/incidents");
  }

  void write(HttpServletResponse res, HttpStatus s, String msg) throws IOException {
    res.setStatus(s.value());
    res.setContentType("application/json");
    om.writeValue(res.getOutputStream(), ErrorHandler.body(s, msg));
  }
}
