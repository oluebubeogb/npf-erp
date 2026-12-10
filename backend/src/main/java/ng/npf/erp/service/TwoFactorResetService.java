package ng.npf.erp.service;

import ng.npf.erp.common.*;
import ng.npf.erp.domain.Domain.*;
import ng.npf.erp.infra.EventsBus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static ng.npf.erp.service.Notifier.map;

/**
 * Admin reset of a user's two-step login (lost authenticator). Who may reset whom is decided by the caller
 * (UsersController.target: Super Admin, or a strictly more senior role whose scope covers the user; never yourself).
 * This service re-checks the actor (own password or a current 2-step code), clears the secret and recovery codes,
 * signs the user out everywhere, forces set-up at the next login, audits and notifies.
 */
@Service
public class TwoFactorResetService {
  private final UserRepo users; private final SessionRepo sessions; private final PasswordEncoder encoder; private final TwoFactorService twoFactor;
  private final AuthService auth; private final AuditService audit; private final Notifier notifier; private final EventsBus bus;

  public TwoFactorResetService(UserRepo users, SessionRepo sessions, PasswordEncoder encoder, TwoFactorService twoFactor, AuthService auth,
                               AuditService audit, Notifier notifier, EventsBus bus) {
    this.users = users; this.sessions = sessions; this.encoder = encoder; this.twoFactor = twoFactor; this.auth = auth;
    this.audit = audit; this.notifier = notifier; this.bus = bus;
  }

  @Transactional(noRollbackFor = ApiException.class)
  public Map<String, Object> reset(AuthUser admin, AppUser target, String scopePath, String reason, String password, String code, AuthService.ClientCtx ctx) {
    AppUser actor = users.findById(admin.id()).orElseThrow();
    String how;
    boolean hasPw = password != null && !password.isEmpty(), hasCode = code != null && !code.isBlank();
    if (!hasPw && !hasCode) throw ApiException.bad("Enter your password or a 2-step code to confirm");
    boolean ok;
    String why = "Wrong password";
    if (hasPw) { ok = encoder.matches(password, actor.passwordHash); how = "password"; }
    else {
      how = "totp";
      if (!actor.totpEnabled) throw ApiException.bad("Enter your password to confirm");
      TwoFactorService.Verdict v = twoFactor.verify(actor, code);
      ok = v.ok(); if (!ok) why = v.message();
    }
    if (!ok) {
      auth.registerFailure(actor, "bad_reauth", ctx);
      audit.record(new AuditService.Entry("user.totp_reset_denied").actor(admin).target("User", target.id).scope(scopePath).flagged(true).data("why", "reauth_failed", "method", how));
      throw ApiException.unauthorized(why);
    }
    if (!target.totpEnabled && target.totpSecretEnc == null && target.totpResetAt == null) throw ApiException.bad("Two-step login is not set up for this account");

    Instant now = Instant.now();
    AppUser t = users.findById(target.id).orElseThrow();
    t.totpEnabled = false; t.totpSecretEnc = null; t.totpLastStep = null; t.totpOffsetSteps = 0; t.totpPendingOffset = null; t.totpPendingStep = null; t.totpPendingAt = null; t.totpResetAt = now; t.totpResetBy = admin.id(); t.updatedAt = now;
    users.save(t);
    int removed = twoFactor.deleteAll(t.id);
    int revoked = sessions.revokeAll(t.id, now, "totp_reset");
    audit.record(new AuditService.Entry("user.totp_reset").actor(admin).target("User", t.id).scope(scopePath).reason(reason).flagged(true)
        .data("recoveryCodesRemoved", removed, "sessionsRevoked", revoked, "reauth", how, "targetRole", t.role));
    bus.toUsers("session.revoked", List.of(t.id), map("reason", "Two-step login was reset by an administrator"));
    String title = "Two-step login reset", body = "Your two-step login was reset by " + actor.fullName + ". Sign in and set up your authenticator again. Reason: " + reason;
    notifier.notify(List.of(t.id), "security", title, body, map("by", admin.id(), "reason", reason), map("title", title, "body", body));
    return map("ok", true, "recoveryCodesRemoved", removed, "sessionsRevoked", revoked);
  }
}
