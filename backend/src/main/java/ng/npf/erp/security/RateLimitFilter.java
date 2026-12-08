package ng.npf.erp.security;

import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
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
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@Component
public class RateLimitFilter extends OncePerRequestFilter {
  private final Env env;
  /** One entry per client IP and limit class. Idle entries are swept every minute (a bucket idle for 2 minutes is full again anyway), plus a hard cap. */
  private record Entry(Bucket bucket, long[] lastUsed) {}
  private final Map<String, Entry> buckets = new ConcurrentHashMap<>();
  private static final int MAX_BUCKETS = Integer.getInteger("npf.rate.maxBuckets", Integer.parseInt(System.getenv().getOrDefault("RATE_LIMIT_MAX_BUCKETS", "50000")));
  public RateLimitFilter(Env env) { this.env = env; }

  @org.springframework.scheduling.annotation.Scheduled(fixedDelay = 60_000, initialDelay = 60_000)
  void sweep() {
    long cutoff = System.nanoTime() - Duration.ofMinutes(2).toNanos();
    buckets.entrySet().removeIf((e) -> e.getValue().lastUsed()[0] - cutoff < 0);
  }

  private Bucket bucket(String key, int perMinute) {
    if (buckets.size() > MAX_BUCKETS) buckets.clear();
    Entry e = buckets.computeIfAbsent(key, k -> new Entry(Bucket.builder()
        .addLimit(Bandwidth.builder().capacity(perMinute).refillIntervally(perMinute, Duration.ofMinutes(1)).build()).build(), new long[1]));
    e.lastUsed()[0] = System.nanoTime();
    return e.bucket();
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
