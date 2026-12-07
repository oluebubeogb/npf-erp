package ng.npf.erp.common;

import jakarta.servlet.http.HttpServletRequest;

/**
 * Express-style "trust proxy N hops": with X-Forwarded-For = a, b, c and N trusted hops, the client
 * is the entry N positions from the right (counting the socket peer as hop 1). Left-most entries
 * are client-controlled and never trusted. Cloudflare (orange) + Coolify/Traefik = 2.
 */
public final class ClientIp {
  private ClientIp() {}
  public static String of(HttpServletRequest req, int hops) {
    String peer = req.getRemoteAddr();
    String xff = req.getHeader("X-Forwarded-For");
    if (xff == null || xff.isBlank() || hops <= 0) return peer;
    String[] parts = xff.split(",");
    int idx = parts.length - hops;
    if (idx < 0) idx = 0;
    String ip = parts[idx].trim();
    return ip.isEmpty() ? peer : ip;
  }
  public static String deviceId(HttpServletRequest req) {
    String v = req.getHeader("X-Device-Id");
    return v != null && v.matches("^[A-Za-z0-9._:-]{8,128}$") ? v : null;
  }
}
