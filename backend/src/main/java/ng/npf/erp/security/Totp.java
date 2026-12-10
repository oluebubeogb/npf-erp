package ng.npf.erp.security;

import org.apache.commons.codec.binary.Base32;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.net.URLEncoder;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;

/** RFC 6238 TOTP (SHA-1, 6 digits, 30 s, configurable drift window) - compatible with Google/Microsoft Authenticator. */
public final class Totp {
  private Totp() {}
  private static final Base32 B32 = new Base32();

  public static String generateSecret() {
    byte[] b = new byte[20]; new SecureRandom().nextBytes(b);
    return B32.encodeToString(b).replace("=", "");
  }
  public static String code(String secret, long step) {
    try {
      Mac mac = Mac.getInstance("HmacSHA1");
      mac.init(new SecretKeySpec(B32.decode(secret.toUpperCase()), "HmacSHA1"));
      byte[] h = mac.doFinal(ByteBuffer.allocate(8).putLong(step).array());
      int o = h[h.length - 1] & 0xf;
      int bin = ((h[o] & 0x7f) << 24) | ((h[o + 1] & 0xff) << 16) | ((h[o + 2] & 0xff) << 8) | (h[o + 3] & 0xff);
      return String.format("%06d", bin % 1_000_000);
    } catch (Exception e) { throw new IllegalStateException(e); }
  }
  /** Typed codes may carry spaces ("123 456" as the apps show them), NBSPs or dashes: keep digits only. */
  public static String clean(String code) { return code == null ? "" : code.replaceAll("[^0-9]", ""); }

  /**
   * Checks the code against the steps now-drift .. now+drift (30 s each; one step of drift = +/-30 s of phone clock error).
   * Returns the matching step number, or -1. Every step is compared (constant time per step) so timing reveals nothing.
   */
  public static long verifyStep(String secret, String code, int drift, long nowMillis) {
    String c = clean(code);
    if (c.length() != 6) return -1;
    long now = nowMillis / 30_000L, hit = -1;
    byte[] given = c.getBytes(StandardCharsets.US_ASCII);
    for (long s = now - Math.max(0, drift); s <= now + Math.max(0, drift); s++) {
      if (MessageDigest.isEqual(code(secret, s).getBytes(StandardCharsets.US_ASCII), given)) hit = s;
    }
    return hit;
  }

  /** Diagnostics for a wrong code: if it matches a step within +/-maxSteps, how many 30 s steps off the phone clock is (else null). */
  public static Long skewSteps(String secret, String code, long nowMillis, int maxSteps) {
    String c = clean(code);
    if (c.length() != 6) return null;
    long now = nowMillis / 30_000L;
    for (int d = 1; d <= maxSteps; d++) {
      if (code(secret, now - d).equals(c)) return (long) -d;   // phone is behind the server
      if (code(secret, now + d).equals(c)) return (long) d;    // phone is ahead of the server
    }
    return null;
  }

  public static boolean verify(String secret, String code) { return verifyStep(secret, code, 1, System.currentTimeMillis()) >= 0; }

  /** "ABCDEFGH" -> "ABCD EFGH" (manual entry key). */
  public static String grouped(String secret) { return secret.replaceAll("(.{4})(?=.)", "$1 "); }

  /** otpauth URI. Google and Microsoft Authenticator only reliably support SHA1 / 6 digits / 30 s, so those are stated explicitly. */
  public static String uri(String issuer, String account, String secret) {
    String i = enc(issuer), a = enc(account);
    return "otpauth://totp/" + i + ":" + a + "?secret=" + secret + "&issuer=" + i + "&algorithm=SHA1&digits=6&period=30";
  }

  private static String enc(String v) { return URLEncoder.encode(v, StandardCharsets.UTF_8).replace("+", "%20"); }
}
