package ng.npf.erp.common;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import org.springframework.stereotype.Component;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Map;

/**
 * AES-256-GCM field encryption. Format: v1:base64(iv[12] | tag[16] | ciphertext) - same as the
 * pilot's Node format, so the key and data are portable.
 */
@Component
public class Crypto {
  private static final SecureRandom RNG = new SecureRandom();
  /** Deterministic JSON: sorted map keys, so hashes survive jsonb key reordering. */
  public static final ObjectMapper STABLE = new ObjectMapper().registerModule(new JavaTimeModule())
      .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS).enable(SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS);
  private final SecretKeySpec key;

  public Crypto(Env env) {
    String raw = env.fieldKey;
    byte[] k = raw.matches("^[0-9a-fA-F]{64}$") ? HexFormat.of().parseHex(raw) : Base64.getDecoder().decode(raw);
    if (k.length != 32) throw new IllegalStateException("FIELD_ENCRYPTION_KEY must be 32 bytes (base64 or 64 hex chars)");
    key = new SecretKeySpec(k, "AES");
  }

  public String encrypt(String plain) {
    try {
      byte[] iv = new byte[12]; RNG.nextBytes(iv);
      Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
      c.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(128, iv));
      byte[] out = c.doFinal(plain.getBytes(StandardCharsets.UTF_8)); // ciphertext || tag
      int ctLen = out.length - 16;
      byte[] buf = new byte[12 + 16 + ctLen];
      System.arraycopy(iv, 0, buf, 0, 12);
      System.arraycopy(out, ctLen, buf, 12, 16);
      System.arraycopy(out, 0, buf, 28, ctLen);
      return "v1:" + Base64.getEncoder().encodeToString(buf);
    } catch (Exception e) { throw new IllegalStateException("encrypt failed", e); }
  }

  public String decrypt(String enc) {
    if (!enc.startsWith("v1:")) throw new IllegalArgumentException("Unknown ciphertext version");
    try {
      byte[] buf = Base64.getDecoder().decode(enc.substring(3));
      byte[] in = new byte[buf.length - 12];
      System.arraycopy(buf, 28, in, 0, buf.length - 28);
      System.arraycopy(buf, 12, in, buf.length - 28, 16);
      Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
      c.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, buf, 0, 12));
      return new String(c.doFinal(in), StandardCharsets.UTF_8);
    } catch (Exception e) { throw new IllegalStateException("decrypt failed", e); }
  }

  public String encryptJson(Object v) { return encrypt(json(v)); }
  public <T> T decryptJson(String enc, Class<T> type) {
    try { return STABLE.readValue(decrypt(enc), type); } catch (Exception e) { throw new IllegalStateException(e); }
  }

  public static String json(Object v) {
    try { return STABLE.writeValueAsString(v); } catch (Exception e) { throw new IllegalStateException(e); }
  }
  /** Round-trip through JSON so values hash identically after being stored as jsonb. */
  @SuppressWarnings("unchecked")
  public static Object normalise(Object v) {
    if (v == null) return null;
    try { return STABLE.readValue(json(v), Object.class); } catch (Exception e) { throw new IllegalStateException(e); }
  }
  public static Map<String, Object> parseMap(String json) {
    if (json == null) return null;
    try { return STABLE.readValue(json, Map.class); } catch (Exception e) { throw new IllegalStateException(e); }
  }

  public static String sha256(String s) {
    try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8))); }
    catch (Exception e) { throw new IllegalStateException(e); }
  }
  public static String randomToken(int bytes) {
    byte[] b = new byte[bytes]; RNG.nextBytes(b);
    return Base64.getUrlEncoder().withoutPadding().encodeToString(b);
  }
}
