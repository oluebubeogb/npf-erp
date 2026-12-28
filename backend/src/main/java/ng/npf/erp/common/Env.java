package ng.npf.erp.common;

import org.springframework.stereotype.Component;

import java.util.Arrays;
import java.util.List;

/** Environment configuration (same variable names as .env.example). Fails fast on missing secrets. */
@Component
public class Env {
  public final String role = opt("NPF_ROLE", "api");
  public final String jwtSecret = req("JWT_ACCESS_SECRET");
  public final int accessTtlSeconds = num("JWT_ACCESS_TTL_SECONDS", 900);
  public final int refreshTtlDays = num("REFRESH_TTL_DAYS", 7);
  public final String fieldKey = req("FIELD_ENCRYPTION_KEY");
  public final String totpIssuer = opt("TOTP_ISSUER", "NPF-ERP");
  /** Global switch for requiring and managing two-step login. Keep enabled unless password-only login is intentional. */
  public final boolean twoFactorEnabled = opt("TWO_FACTOR_ENABLED", "true").equalsIgnoreCase("true");
  /** How many 30 s steps either side of "now" a code may be off (phone clock drift). 1 = +/-30 s. */
  public final int totpAllowedDriftSteps = Math.max(0, Math.min(4, num("TOTP_ALLOWED_DRIFT_STEPS", 1)));
  /** Widest phone clock offset (in 30 s steps) that may be learned during a two-code confirmation. 10 = about 5 min; capped at 120; 0 turns it off. */
  public final int totpMaxResyncSteps = Math.max(0, Math.min(120, num("TOTP_MAX_RESYNC_STEPS", 10)));
  public final List<String> totpRequiredRoles = list("TOTP_REQUIRED_ROLES", "SUPER_ADMIN,ZONE_ADMIN,COMMAND_ADMIN,AREA_ADMIN,DPO");
  public final List<String> corsOrigins = list("CORS_ORIGINS", "");
  public final boolean kafkaEnabled = opt("KAFKA_ENABLED", "false").equalsIgnoreCase("true");
  public final int loginMaxFailures = num("LOGIN_MAX_FAILURES", 5);
  public final int lockoutMinutes = num("LOCKOUT_MINUTES", 15);
  public final boolean cookieSecure = opt("COOKIE_SECURE", "true").equalsIgnoreCase("true");
  public final int trustProxyHops = num("TRUST_PROXY_HOPS", 2);
  public final int zoneSessionDefaultMinutes = num("ZONE_SESSION_DEFAULT_MINUTES", 120);
  public final int rateLimitPerMinute = num("RATE_LIMIT_PER_MINUTE", 300);
  public final int loginRateLimitPerMinute = num("LOGIN_RATE_LIMIT_PER_MINUTE", 10);
  public final int escalationPollSeconds = num("ESCALATION_POLL_SECONDS", 5);

  public Env() {
    if (jwtSecret.length() < 32) throw new IllegalStateException("JWT_ACCESS_SECRET must be at least 32 characters");
  }

  public boolean isWorker() { return "worker".equalsIgnoreCase(role); }

  public static String opt(String k, String def) {
    String v = System.getenv(k);
    return v == null || v.isBlank() ? def : v.trim();
  }
  static String req(String k) {
    String v = System.getenv(k);
    if (v == null || v.isBlank()) throw new IllegalStateException("Missing required environment variable " + k);
    return v.trim();
  }
  static int num(String k, int def) {
    try { return Integer.parseInt(opt(k, String.valueOf(def))); } catch (NumberFormatException e) { return def; }
  }
  static List<String> list(String k, String def) {
    return Arrays.stream(opt(k, def).split(",")).map(String::trim).filter(s -> !s.isEmpty()).toList();
  }
}
