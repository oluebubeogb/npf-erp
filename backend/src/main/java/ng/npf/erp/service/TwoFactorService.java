package ng.npf.erp.service;

import ng.npf.erp.common.*;
import ng.npf.erp.domain.Domain.*;
import ng.npf.erp.security.Totp;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Instant;
import java.util.*;

import static ng.npf.erp.service.Notifier.map;

/**
 * Two-step login for signed-in users (Security page) and one-time recovery codes.
 * Recovery codes: 10 per batch, shown once, stored only as Argon2id hashes, each usable once at sign-in in place of
 * the authenticator code. Issuing a new batch deletes every unused code from the old one.
 */
@Service
public class TwoFactorService {
  public static final int CODES = 10;
  private static final char[] ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ".toCharArray();
  private static final SecureRandom RNG = new SecureRandom();

  private final UserRepo users; private final PasswordEncoder encoder; private final JdbcTemplate jdbc; private final AuditService audit;
  private final Crypto crypto; private final Env env;

  public TwoFactorService(UserRepo users, PasswordEncoder encoder, JdbcTemplate jdbc, AuditService audit, Crypto crypto, Env env) {
    this.users = users; this.encoder = encoder; this.jdbc = jdbc; this.audit = audit; this.crypto = crypto; this.env = env;
  }

  static String newCode() {
    StringBuilder b = new StringBuilder(9);
    for (int i = 0; i < 8; i++) { if (i == 4) b.append('-'); b.append(ALPHABET[RNG.nextInt(ALPHABET.length)]); }
    return b.toString();
  }

  /** Upper-case, drop spaces and dashes, then re-insert the dash: "abcd efgh" and "ABCD-EFGH" are the same code. */
  public static String normalise(String raw) {
    if (raw == null) return "";
    String s = raw.toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]", "");
    return s.length() == 8 ? s.substring(0, 4) + "-" + s.substring(4) : s;
  }

  /** Replace the user's codes with a fresh batch and return the plain codes (shown once). */
  @Transactional
  public List<String> issue(UUID userId) {
    jdbc.update("DELETE FROM recovery_code WHERE user_id = ?", userId);
    List<String> out = new ArrayList<>(CODES);
    for (int i = 0; i < CODES; i++) {
      String c = newCode();
      out.add(c);
      jdbc.update("INSERT INTO recovery_code(id, user_id, code_hash) VALUES (?, ?, ?)", UUID.randomUUID(), userId, encoder.encode(c));
    }
    return out;
  }

  /** Remove every recovery code of a user (e.g. when an admin resets their 2-step login). Returns how many existed. */
  public int deleteAll(UUID userId) { return jdbc.update("DELETE FROM recovery_code WHERE user_id = ?", userId); }

  public int remaining(UUID userId) {
    Integer n = jdbc.queryForObject("SELECT count(*)::int FROM recovery_code WHERE user_id = ? AND used_at IS NULL", Integer.class, userId);
    return n == null ? 0 : n;
  }

  /** Spend a code. Returns codes left, or -1 when it does not match an unused code. */
  @Transactional
  public int consume(UUID userId, String raw) {
    String code = normalise(raw);
    if (!code.matches("^[A-Z0-9]{4}-[A-Z0-9]{4}$")) return -1;
    List<Map<String, Object>> rows = jdbc.queryForList("SELECT id, code_hash FROM recovery_code WHERE user_id = ? AND used_at IS NULL", userId);
    for (Map<String, Object> r : rows) {
      if (encoder.matches(code, (String) r.get("code_hash"))) {
        int n = jdbc.update("UPDATE recovery_code SET used_at = now() WHERE id = ? AND used_at IS NULL", r.get("id"));
        return n == 1 ? remaining(userId) : -1;
      }
    }
    return -1;
  }

  public Map<String, Object> status(AuthUser u) {
    AppUser user = users.findById(u.id()).orElseThrow();
    return map("enabled", user.totpEnabled, "required", env.totpRequiredRoles.contains(user.role), "recoveryCodesLeft", user.totpEnabled ? remaining(u.id()) : 0,
        "recoveryCodesTotal", CODES);
  }

  /** Signed-in setup: new secret (not active until confirmed). */
  public Map<String, Object> setup(AuthUser u) {
    AppUser user = users.findById(u.id()).orElseThrow();
    if (user.totpEnabled) throw ApiException.bad("Two-step login is already on");
    String secret = Totp.generateSecret();
    user.totpSecretEnc = crypto.encrypt(secret); user.updatedAt = Instant.now();
    users.save(user);
    String url = Totp.uri(env.totpIssuer, user.email, secret);
    return map("secret", secret, "otpauthUrl", url, "qrDataUrl", AuthService.qr(url));
  }

  @Transactional
  public Map<String, Object> confirm(AuthUser u, String code) {
    AppUser user = users.findById(u.id()).orElseThrow();
    if (user.totpEnabled) throw ApiException.bad("Two-step login is already on");
    if (user.totpSecretEnc == null) throw ApiException.bad("Start setup first");
    if (!Totp.verify(crypto.decrypt(user.totpSecretEnc), code)) throw ApiException.unauthorized("Wrong code");
    user.totpEnabled = true; user.updatedAt = Instant.now();
    users.save(user);
    List<String> codes = issue(user.id);
    audit.record(new AuditService.Entry("auth.totp_enabled").actor(u).target("User", u.id()).data("recoveryCodes", codes.size()));
    return map("enabled", true, "recoveryCodes", codes);
  }

  /** New batch; needs a current authenticator code (re-authentication). */
  @Transactional
  public Map<String, Object> regenerate(AuthUser u, String code) {
    AppUser user = users.findById(u.id()).orElseThrow();
    if (!user.totpEnabled || user.totpSecretEnc == null) throw ApiException.bad("Turn on two-step login first");
    if (code == null || !Totp.verify(crypto.decrypt(user.totpSecretEnc), code)) {
      audit.record(new AuditService.Entry("auth.recovery_codes_regenerate_failed").actor(u).target("User", u.id()).flagged(true));
      throw ApiException.unauthorized("Wrong code");
    }
    int old = remaining(u.id());
    List<String> codes = issue(user.id);
    audit.record(new AuditService.Entry("auth.recovery_codes_regenerated").actor(u).target("User", u.id()).data("previousUnused", old, "issued", codes.size()));
    return map("recoveryCodes", codes);
  }
}
