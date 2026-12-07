package ng.npf.erp.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import ng.npf.erp.common.Env;
import org.springframework.stereotype.Component;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.Map;
import java.util.Optional;

/** HS256 JWTs: access tokens (typ=access, bound to session + device) and short-lived TOTP enrolment tokens. */
@Component
public class JwtService {
  private final SecretKey key;
  private final Env env;
  public JwtService(Env env) { this.env = env; this.key = Keys.hmacShaKeyFor(env.jwtSecret.getBytes(StandardCharsets.UTF_8)); }

  public String sign(Map<String, Object> claims, String subject, long ttlSeconds) {
    Instant now = Instant.now();
    return Jwts.builder().claims(claims).subject(subject).issuedAt(Date.from(now)).expiration(Date.from(now.plusSeconds(ttlSeconds))).signWith(key).compact();
  }
  public String access(String userId, String sessionId, String deviceId, String role) {
    return sign(Map.of("sid", sessionId, "did", deviceId, "role", role, "typ", "access"), userId, env.accessTtlSeconds);
  }
  public Optional<Claims> verify(String token) {
    try { return Optional.of(Jwts.parser().verifyWith(key).build().parseSignedClaims(token).getPayload()); }
    catch (Exception e) { return Optional.empty(); }
  }
}
