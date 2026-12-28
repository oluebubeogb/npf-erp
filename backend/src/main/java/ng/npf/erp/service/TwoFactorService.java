package ng.npf.erp.service;

import ng.npf.erp.common.*;
import ng.npf.erp.domain.Domain.*;
import ng.npf.erp.security.Totp;
import ng.npf.erp.security.TotpClock;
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

  /**
   * Outcome of checking an authenticator code. skewSeconds: the code is right for a time beyond the learnable range.
   * confirmOffsetSeconds: the code matched a clock offset that is not learned yet; the next code confirms it.
   */
  public record Verdict(boolean ok, boolean replay, Long skewSeconds, Long confirmOffsetSeconds) {
    public String message() {
      if (ok) return null;
      if (confirmOffsetSeconds != null) {
        long min = Math.max(1, Math.round(Math.abs(confirmOffsetSeconds) / 60.0));
        return "Your phone's clock is about " + min + " min off. Enter the next code to confirm.";
      }
      if (replay) return "That code was already used. Wait for the next code and try again.";
      String hint = "Check your phone's date & time (automatic time is recommended).";
      if (skewSeconds != null) {
        long min = Math.max(1, Math.round(Math.abs(skewSeconds) / 60.0));
        return "Wrong code. Your phone's clock looks about " + min + " min " + (skewSeconds > 0 ? "ahead" : "behind") + ". " + hint;
      }
      return "Wrong code. " + hint + " Then enter the newest code (they change every 30 seconds).";
    }
  }

  /**
   * Checks a code against the user's learned clock offset (see TotpClock) and, if valid, spends its step so it cannot be used
   * twice. A phone whose clock is off by more than the normal drift is learned in two codes: the first only records a candidate
   * (Verdict.confirmOffsetSeconds), the next, later code confirms and saves the offset. The user entity is updated to match the
   * database so a later save() of the same instance keeps it.
   */
  public Verdict verify(AppUser user, String code) {
    if (user.totpSecretEnc == null) return new Verdict(false, false, null, null);
    String secret = crypto.decrypt(user.totpSecretEnc);
    var state = new TotpClock.State(user.totpOffsetSteps, user.totpPendingOffset, user.totpPendingStep, user.totpPendingAt, user.totpLastStep);
    var d = TotpClock.check(secret, code, state, System.currentTimeMillis(), env.totpAllowedDriftSteps, env.totpMaxResyncSteps, !user.totpEnabled);
    switch (d.kind()) {
      case WRONG: return new Verdict(false, false, d.skewSeconds(), null);
      case REPLAY: return new Verdict(false, true, null, null);
      case NEED_NEXT: {
        var n = d.next();
        if (n != state) {
          jdbc.update("UPDATE app_user SET totp_pending_offset = ?, totp_pending_step = ?, totp_pending_at = ? WHERE id = ?",
              n.pendingOffset(), n.pendingStep(), n.pendingAt() == null ? null : java.sql.Timestamp.from(n.pendingAt()), user.id);
          user.totpPendingOffset = n.pendingOffset(); user.totpPendingStep = n.pendingStep(); user.totpPendingAt = n.pendingAt();
        }
        return new Verdict(false, false, null, d.offsetSeconds());
      }
      default: {
        var n = d.next();
        String cond = d.monotonic() ? "(totp_last_step IS NULL OR totp_last_step < ?)" : "(totp_last_step IS NULL OR totp_last_step <> ?)";
        int rows = jdbc.update("UPDATE app_user SET totp_last_step = ?, totp_offset_steps = ?, totp_pending_offset = NULL, totp_pending_step = NULL, totp_pending_at = NULL WHERE id = ? AND " + cond,
            d.step(), n.offset(), user.id, d.step());
        if (rows == 0) return new Verdict(false, true, null, null);
        int before = user.totpOffsetSteps;
        user.totpLastStep = d.step(); user.totpOffsetSteps = n.offset();
        user.totpPendingOffset = null; user.totpPendingStep = null; user.totpPendingAt = null;
        if (d.event() != null) {
          audit.record(new AuditService.Entry("auth.totp_offset_" + d.event()).actor(user.id, user.role).target("User", user.id)
              .data("minutes", n.offset() * 0.5, "previousMinutes", before * 0.5, "steps", n.offset()));
        }
        return new Verdict(true, false, null, null);
      }
    }
  }

  public Map<String, Object> status(AuthUser u) {
    AppUser user = users.findById(u.id()).orElseThrow();
    return map("globallyEnabled", env.twoFactorEnabled, "enabled", user.totpEnabled, "resetPending", user.totpResetAt != null && !user.totpEnabled, "required", env.twoFactorEnabled && env.totpRequiredRoles.contains(user.role), "recoveryCodesLeft", user.totpEnabled ? remaining(u.id()) : 0,
        "recoveryCodesTotal", CODES);
  }

  /**
   * The pending (not yet confirmed) secret for a user. It is reused until setup is confirmed, so a page reload or a second
   * visit shows the same QR the authenticator app may already hold. restart=true ("Start over") issues a new one.
   */
  @Transactional
  public Map<String, Object> pendingSecret(AppUser user, boolean restart) {
    String secret = !restart && user.totpSecretEnc != null ? crypto.decrypt(user.totpSecretEnc) : null;
    if (secret == null) {
      secret = Totp.generateSecret();
      user.totpSecretEnc = crypto.encrypt(secret); user.totpLastStep = null; user.updatedAt = Instant.now();
      // a new secret is a new authenticator entry: forget any learned clock offset and pending candidate
      user.totpOffsetSteps = 0; user.totpPendingOffset = null; user.totpPendingStep = null; user.totpPendingAt = null;
      users.save(user);
    }
    String url = Totp.uri(env.totpIssuer, user.email, secret);
    return map("secret", secret, "secretGrouped", Totp.grouped(secret), "otpauthUrl", url, "qrDataUrl", AuthService.qr(url));
  }

  /** Signed-in setup: pending secret (not active until confirmed). */
  public Map<String, Object> setup(AuthUser u, boolean restart) {
    requireGloballyEnabled();
    AppUser user = users.findById(u.id()).orElseThrow();
    if (user.totpEnabled) throw ApiException.bad("Two-step login is already on");
    return pendingSecret(user, restart);
  }

  /** noRollbackFor: a wrong code must still keep the pending-candidate / audit writes made while checking it. */
  @Transactional(noRollbackFor = ApiException.class)
  public Map<String, Object> confirm(AuthUser u, String code) {
    requireGloballyEnabled();
    AppUser user = users.findById(u.id()).orElseThrow();
    if (user.totpEnabled) throw ApiException.bad("Two-step login is already on");
    if (user.totpSecretEnc == null) throw ApiException.bad("Start setup first");
    Verdict v = verify(user, code);
    if (!v.ok()) throw ApiException.bad(v.message());
    user.totpEnabled = true; user.totpResetAt = null; user.totpResetBy = null; user.updatedAt = Instant.now();
    users.save(user);
    List<String> codes = issue(user.id);
    audit.record(new AuditService.Entry("auth.totp_enabled").actor(u).target("User", u.id()).data("recoveryCodes", codes.size()));
    return map("enabled", true, "recoveryCodes", codes);
  }

  /** New batch; needs a current authenticator code (re-authentication). */
  @Transactional(noRollbackFor = ApiException.class)
  public Map<String, Object> regenerate(AuthUser u, String code) {
    requireGloballyEnabled();
    AppUser user = users.findById(u.id()).orElseThrow();
    if (!user.totpEnabled || user.totpSecretEnc == null) throw ApiException.bad("Turn on two-step login first");
    Verdict v = verify(user, code);
    if (!v.ok()) {
      audit.record(new AuditService.Entry("auth.recovery_codes_regenerate_failed").actor(u).target("User", u.id()).flagged(true));
      throw ApiException.bad(v.message());
    }
    int old = remaining(u.id());
    List<String> codes = issue(user.id);
    audit.record(new AuditService.Entry("auth.recovery_codes_regenerated").actor(u).target("User", u.id()).data("previousUnused", old, "issued", codes.size()));
    return map("recoveryCodes", codes);
  }

  private void requireGloballyEnabled() {
    if (!env.twoFactorEnabled) throw ApiException.bad("Two-step login is disabled by the system administrator");
  }
}
