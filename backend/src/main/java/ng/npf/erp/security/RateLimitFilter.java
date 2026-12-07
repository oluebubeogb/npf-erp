package ng.npf.erp.security;

import io.github.bucket4j.Bandwidth;
import io.github.bucket4j.Bucket;
import io.github.bucket4j.ConsumptionProbe;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import ng.npf.erp.common.ClientIp;
import ng.npf.erp.common.Env;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/** Per-client-IP token buckets (Bucket4j): a global limit plus stricter limits on login and refresh. In-memory per instance. */
@Component
public class RateLimitFilter extends OncePerRequestFilter {
  private final Env env;
  private final Map<String, Bucket> buckets = new ConcurrentHashMap<>();
  public RateLimitFilter(Env env) { this.env = env; }

  private Bucket bucket(String key, int perMinute) {
    if (buckets.size() > 100_000) buckets.clear();
    return buckets.computeIfAbsent(key, k -> Bucket.builder()
        .addLimit(Bandwidth.builder().capacity(perMinute).refillIntervally(perMinute, Duration.ofMinutes(1)).build()).build());
  }

  @Override
  protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain) throws ServletException, IOException {
    String p = req.getRequestURI();
    if (p.startsWith("/health") || p.startsWith("/actuator") || p.equals("/ws")) { chain.doFilter(req, res); return; }
    String ip = ClientIp.of(req, env.trustProxyHops);
    String cls; int limit;
    if (p.equals("/auth/login") || p.startsWith("/auth/totp/") || p.startsWith("/auth/2fa/")) { cls = "login"; limit = env.loginRateLimitPerMinute; }
    else if (p.equals("/auth/refresh")) { cls = "refresh"; limit = 30; }
    else { cls = "all"; limit = env.rateLimitPerMinute; }
    ConsumptionProbe probe = bucket(cls + "|" + ip, limit).tryConsumeAndReturnRemaining(1);
    res.setHeader("X-RateLimit-Limit", String.valueOf(limit));
    res.setHeader("X-RateLimit-Remaining", String.valueOf(probe.getRemainingTokens()));
    if (!probe.isConsumed()) {
      res.setStatus(429);
      res.setHeader("Retry-After", String.valueOf(Math.max(1, probe.getNanosToWaitForRefill() / 1_000_000_000L)));
      res.setContentType("application/json");
      res.getWriter().write("{\"statusCode\":429,\"message\":\"Too many requests\",\"error\":\"Too Many Requests\"}");
      return;
    }
    chain.doFilter(req, res);
  }
}
