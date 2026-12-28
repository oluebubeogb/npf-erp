package ng.npf.erp.service;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.EncodeHintType;
import com.google.zxing.client.j2se.MatrixToImageWriter;
import com.google.zxing.qrcode.QRCodeWriter;
import io.jsonwebtoken.Claims;
import ng.npf.erp.common.*;
import ng.npf.erp.domain.Domain.*;
import ng.npf.erp.infra.EventsBus;
import ng.npf.erp.security.JwtService;
import ng.npf.erp.security.Totp;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayOutputStream;
import java.time.Instant;
import java.util.*;

import static ng.npf.erp.service.Notifier.map;

@Service
public class AuthService {
  public record ClientCtx(String ip, String userAgent, String deviceId, String deviceLabel) {}

  private final UserRepo users; private final SessionRepo sessions; private final PasswordEncoder encoder; private final JwtService jwt;
  private final AuditService audit; private final EventsBus bus; private final Crypto crypto; private final Env env; private final TwoFactorService twoFactor;
  /** Used to equalise timing for unknown emails. */
  private final String dummyHash;

  public AuthService(UserRepo users, SessionRepo sessions, PasswordEncoder encoder, JwtService jwt, AuditService audit, EventsBus bus, Crypto crypto, Env env, TwoFactorService twoFactor) {
    this.twoFactor = twoFactor;
    this.users = users; this.sessions = sessions; this.encoder = encoder; this.jwt = jwt; this.audit = audit; this.bus = bus; this.crypto = crypto; this.env = env;
    this.dummyHash = encoder.encode(Crypto.randomToken(16));
  }

  private AuditService.Entry a(String action, AppUser u, ClientCtx ctx) {
    AuditService.Entry e = new AuditService.Entry(action).client(ctx.ip(), ctx.deviceId());
    return u == null ? e : e.actor(u.id, u.role);
  }

  public Map<String, Object> login(String email, String password, String totp, ClientCtx ctx) { return login(email, password, totp, null, ctx); }

  public Map<String, Object> login(String email, String password, String totp, String recoveryCode, ClientCtx ctx) {
    String em = email.toLowerCase().trim();
    AppUser user = users.findByEmail(em).orElse(null);
    if (user == null) {
      encoder.matches(password, dummyHash);
      audit.record(a("auth.login_failed", null, ctx).data("email", em, "why", "unknown_user"));
      throw ApiException.unauthorized("Wrong email or password");
    }
    if (!user.active) {
      audit.record(a("auth.login_failed", user, ctx).data("why", "disabled"));
      throw ApiException.unauthorized("Account disabled");
    }
    if (user.lockedUntil != null && user.lockedUntil.isAfter(Instant.now())) {
      audit.record(a("auth.login_blocked_locked", user, ctx));
      throw ApiException.forbidden("Account locked. Try again after " + user.lockedUntil);
    }
    if (!encoder.matches(password, user.passwordHash)) { registerFailure(user, "bad_password", ctx); throw ApiException.unauthorized("Wrong email or password"); }

    if (env.twoFactorEnabled && (env.totpRequiredRoles.contains(user.role) || user.totpEnabled || user.totpResetAt != null)) {
      if (!user.totpEnabled || user.totpSecretEnc == null) {
        String enrolToken = jwt.sign(Map.of("did", ctx.deviceId(), "typ", "totp-enrol"), user.id.toString(), 600);
        audit.record(a("auth.totp_enrolment_required", user, ctx));
        return map("status", "ENROL_REQUIRED", "enrolToken", enrolToken);
      }
      if ((totp == null || totp.isEmpty()) && recoveryCode != null && !recoveryCode.isBlank()) {
        int left = twoFactor.consume(user.id, recoveryCode);
        if (left < 0) { registerFailure(user, "bad_recovery_code", ctx); throw ApiException.unauthorized("Recovery code not valid or already used"); }
        audit.record(a("auth.recovery_code_used", user, ctx).flagged(true).data("remaining", left));
        Map<String, Object> r = startSession(user, ctx);
        r.put("recoveryCodesLeft", left);
        return r;
      }
      if (totp == null || totp.isEmpty()) return map("status", "TOTP_REQUIRED");
      TwoFactorService.Verdict v = twoFactor.verify(user, totp);
      if (!v.ok()) {
        if (v.replay()) audit.record(a("auth.totp_replay_rejected", user, ctx).flagged(true));
        else {
          registerFailure(user, v.confirmOffsetSeconds() != null ? "totp_clock_confirm" : "bad_totp", ctx);
          if (v.skewSeconds() != null) audit.record(a("auth.totp_clock_skew", user, ctx).data("skewSeconds", v.skewSeconds()));
        }
        throw ApiException.unauthorized(v.message());
      }
    }
    return startSession(user, ctx);
  }

  /** Counts a failed attempt toward the account lockout. */
  public void registerFailure(AppUser user, String why, ClientCtx ctx) {
    int failed = user.failedLogins + 1;
    boolean lock = failed >= env.loginMaxFailures;
    user.failedLogins = lock ? 0 : failed;
    if (lock) user.lockedUntil = Instant.now().plusSeconds(env.lockoutMinutes * 60L);
    user.updatedAt = Instant.now();
    users.save(user);
    audit.record(a("auth.login_failed", user, ctx).data("why", why, "failed", failed));
    if (lock) audit.record(a("auth.account_locked", user, ctx).flagged(true).data("minutes", env.lockoutMinutes));
  }

  /** One-device rule: revoke every other live session, then bind a new one to this device. */
  @Transactional
  public Map<String, Object> startSession(AppUser user, ClientCtx ctx) {
    Instant now = Instant.now();
    List<DeviceSession> live = sessions.findByUserIdAndRevokedAtIsNullAndExpiresAtAfter(user.id, now);
    for (DeviceSession s : live) {
      String reason = s.deviceId.equals(ctx.deviceId()) ? "relogin_same_device" : "new_device_login";
      s.revokedAt = now; s.revokedReason = reason;
      sessions.save(s);
      if (reason.equals("new_device_login")) {
        audit.record(a("auth.device_switch", user, ctx).target("DeviceSession", s.id)
            .data("fromDevice", s.deviceId, "fromLabel", s.deviceLabel, "toDevice", ctx.deviceId(), "toLabel", ctx.deviceLabel()));
      }
    }
    if (!live.isEmpty()) bus.toUsers("session.revoked", List.of(user.id), map("sessionIds", live.stream().map(s -> s.id).toList(), "reason", "Signed in on another device"));
    DeviceSession s = new DeviceSession();
    s.id = UUID.randomUUID(); s.userId = user.id; s.deviceId = ctx.deviceId();
    s.deviceLabel = trunc(ctx.deviceLabel(), 120); s.userAgent = trunc(ctx.userAgent(), 300); s.ip = ctx.ip();
    s.expiresAt = now.plusSeconds(env.refreshTtlDays * 86400L);
    String refresh = s.id + ".0." + Crypto.randomToken(32);
    s.refreshHash = Crypto.sha256(refresh);
    sessions.save(s);
    user.failedLogins = 0; user.lockedUntil = null; user.lastLoginAt = now; user.updatedAt = now;
    users.save(user);
    audit.record(a("auth.login", user, ctx).target("DeviceSession", s.id).data("deviceLabel", ctx.deviceLabel(), "revokedSessions", live.size()));
    return map("status", "OK", "accessToken", jwt.access(user.id.toString(), s.id.toString(), ctx.deviceId(), user.role),
        "refreshToken", refresh, "sessionId", s.id, "expiresIn", env.accessTtlSeconds);
  }

  private static String trunc(String s, int n) { return s == null ? null : s.length() > n ? s.substring(0, n) : s; }

  /** Rotating refresh. Presenting an old (already-rotated) token is treated as theft: the session is revoked. */
  @Transactional(noRollbackFor = ApiException.class)
  public Map<String, Object> refresh(String token, String deviceId, String ip) {
    String[] parts = token.split("\\.");
    if (parts.length < 3 || !parts[0].matches("^[0-9a-f-]{36}$")) throw ApiException.unauthorized("Invalid refresh token");
    UUID sid = UUID.fromString(parts[0]);
    DeviceSession s = sessions.findById(sid).orElse(null);
    if (s == null || s.revokedAt != null || s.expiresAt.isBefore(Instant.now())) throw ApiException.unauthorized("Session ended");
    AppUser user = users.findById(s.userId).orElseThrow();
    ClientCtx ctx = new ClientCtx(ip, null, deviceId, null);
    if (!s.deviceId.equals(deviceId)) {
      audit.record(a("auth.refresh_device_mismatch", user, ctx).flagged(true).target("DeviceSession", sid));
      throw ApiException.unauthorized("Device mismatch");
    }
    if (!Crypto.sha256(token).equals(s.refreshHash)) {
      s.revokedAt = Instant.now(); s.revokedReason = "refresh_token_reuse";
      sessions.saveAndFlush(s);
      audit.record(a("auth.refresh_reuse_detected", user, ctx).flagged(true).target("DeviceSession", sid));
      bus.toUsers("session.revoked", List.of(s.userId), map("sessionIds", List.of(sid), "reason", "Security: token reuse detected"));
      throw ApiException.unauthorized("Session revoked");
    }
    if (!user.active) throw ApiException.unauthorized("Account disabled");
    int seq = s.refreshSeq + 1;
    String next = sid + "." + seq + "." + Crypto.randomToken(32);
    // conditional update guards against two concurrent refreshes both succeeding
    if (sessions.rotate(sid, s.refreshHash, Crypto.sha256(next), seq, Instant.now()) != 1) throw ApiException.unauthorized("Session changed, sign in again");
    return map("status", "OK", "accessToken", jwt.access(user.id.toString(), sid.toString(), deviceId, user.role), "refreshToken", next, "sessionId", sid, "expiresIn", env.accessTtlSeconds);
  }

  @Transactional
  public Map<String, Object> logout(AuthUser u) {
    sessions.findById(u.sessionId()).filter(s -> s.revokedAt == null).ifPresent(s -> { s.revokedAt = Instant.now(); s.revokedReason = "logout"; sessions.save(s); });
    audit.record(new AuditService.Entry("auth.logout").actor(u).target("DeviceSession", u.sessionId()));
    return map("ok", true);
  }

  @Transactional
  public Map<String, Object> forceLogout(AuthUser admin, UUID userId, String reason) {
    int n = sessions.revokeAll(userId, Instant.now(), "admin_force_logout");
    audit.record(new AuditService.Entry("auth.force_logout").actor(admin).target("User", userId).reason(reason).data("sessions", n));
    bus.toUsers("session.revoked", List.of(userId), map("reason", "Signed out by an administrator"));
    return map("revoked", n);
  }

  private Claims enrolClaims(String token) {
    return jwt.verify(token).filter(c -> "totp-enrol".equals(c.get("typ"))).orElseThrow(() -> ApiException.unauthorized("Enrolment link expired, sign in again"));
  }

  /** Pending secret for sign-in enrolment. Reused until activated (restart=true starts over with a new one). */
  public Map<String, Object> beginEnrol(String enrolToken, boolean restart) {
    if (!env.twoFactorEnabled) throw ApiException.bad("Two-step login is disabled by the system administrator");
    Claims c = enrolClaims(enrolToken);
    AppUser user = users.findById(UUID.fromString(c.getSubject())).orElseThrow(() -> ApiException.unauthorized("Enrolment link expired, sign in again"));
    if (user.totpEnabled) throw ApiException.bad("Two-step login already set up");
    return twoFactor.pendingSecret(user, restart);
  }

  static String qr(String text) {
    try {
      var m = new QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, 220, 220, Map.of(EncodeHintType.MARGIN, 1));
      ByteArrayOutputStream out = new ByteArrayOutputStream();
      MatrixToImageWriter.writeToStream(m, "PNG", out);
      return "data:image/png;base64," + Base64.getEncoder().encodeToString(out.toByteArray());
    } catch (Exception e) { throw new IllegalStateException(e); }
  }

  public Map<String, Object> activateTotp(String enrolToken, String code, ClientCtx ctx) {
    if (!env.twoFactorEnabled) throw ApiException.bad("Two-step login is disabled by the system administrator");
    Claims c = enrolClaims(enrolToken);
    if (!Objects.equals(c.get("did"), ctx.deviceId())) throw ApiException.unauthorized("Device mismatch");
    AppUser user = users.findById(UUID.fromString(c.getSubject())).orElseThrow();
    if (user.totpSecretEnc == null) throw ApiException.bad("Start enrolment first");
    TwoFactorService.Verdict v = twoFactor.verify(user, code);
    if (!v.ok()) {
      if (v.skewSeconds() != null) audit.record(a("auth.totp_clock_skew", user, ctx).data("skewSeconds", v.skewSeconds()));
      throw ApiException.unauthorized(v.message());
    }
    user.totpEnabled = true; user.totpResetAt = null; user.totpResetBy = null;
    users.save(user);
    List<String> codes = twoFactor.issue(user.id);
    audit.record(a("auth.totp_enabled", user, ctx).data("recoveryCodes", codes.size()));
    Map<String, Object> r = startSession(user, ctx);
    r.put("recoveryCodes", codes);
    return r;
  }

  public Map<String, Object> sessions(AuthUser u) {
    List<Map<String, Object>> rows = sessions.findTop10ByUserIdOrderByCreatedAtDesc(u.id()).stream().map(s -> map(
        "id", s.id, "deviceId", s.deviceId, "deviceLabel", s.deviceLabel, "userAgent", s.userAgent, "ip", s.ip, "createdAt", s.createdAt,
        "lastSeenAt", s.lastSeenAt, "revokedAt", s.revokedAt, "revokedReason", s.revokedReason, "expiresAt", s.expiresAt)).toList();
    return map("current", rows.stream().filter(r -> r.get("id").equals(u.sessionId())).findFirst().orElse(null), "recent", rows);
  }
}
