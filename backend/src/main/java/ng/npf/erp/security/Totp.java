package ng.npf.erp.security;

import org.apache.commons.codec.binary.Base32;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.net.URLEncoder;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;

/** RFC 6238 TOTP (SHA-1, 6 digits, 30 s, +/-1 step window) - compatible with Google/Microsoft Authenticator. */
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
  public static boolean verify(String secret, String code) {
    if (code == null || !code.matches("^\\d{6}$")) return false;
    long step = System.currentTimeMillis() / 30_000L;
    boolean ok = false;
    for (long s = step - 1; s <= step + 1; s++) {
      ok |= MessageDigest.isEqual(code(secret, s).getBytes(StandardCharsets.US_ASCII), code.getBytes(StandardCharsets.US_ASCII));
    }
    return ok;
  }
  public static String uri(String issuer, String account, String secret) {
    String i = URLEncoder.encode(issuer, StandardCharsets.UTF_8).replace("+", "%20");
    String a = URLEncoder.encode(account, StandardCharsets.UTF_8).replace("+", "%20");
    return "otpauth://totp/" + i + ":" + a + "?secret=" + secret + "&period=30&digits=6&algorithm=SHA1&issuer=" + i;
  }
}
