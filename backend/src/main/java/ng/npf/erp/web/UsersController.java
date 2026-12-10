package ng.npf.erp.web;

import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import jakarta.persistence.EntityManager;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import ng.npf.erp.common.ApiException;
import ng.npf.erp.common.AuthUser;
import ng.npf.erp.common.ClientIp;
import ng.npf.erp.common.Env;
import jakarta.servlet.http.HttpServletRequest;
import ng.npf.erp.domain.Domain.*;
import ng.npf.erp.service.AuditService;
import ng.npf.erp.service.AuthService;
import ng.npf.erp.service.ScopeService;
import ng.npf.erp.service.TwoFactorResetService;
import ng.npf.erp.service.TwoFactorService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.*;

import static ng.npf.erp.service.Notifier.map;

@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@RestController
@RequestMapping("/users")
public class UsersController {
  private static final String[] MANAGERS = {"SUPER_ADMIN", "ZONE_ADMIN", "COMMAND_ADMIN", "AREA_ADMIN", "DPO", "UNIT_HEAD"};
  static final String ROLES = "^(SUPER_ADMIN|ZONE_ADMIN|COMMAND_ADMIN|AREA_ADMIN|DPO|UNIT_HEAD|DISPATCHER|OFFICER|AUDITOR)$";
  private final UserRepo users; private final OrgNodeRepo nodes; private final PersonnelRepo personnel; private final SessionRepo sessions;
  private final EntityManager em; private final AuditService audit; private final ScopeService scope; private final AuthService auth; private final PasswordEncoder encoder; private final TwoFactorService twoFactor;
  private final TwoFactorResetService twoFactorReset; private final Env env;

  public UsersController(UserRepo users, OrgNodeRepo nodes, PersonnelRepo personnel, SessionRepo sessions, EntityManager em, AuditService audit,
                         ScopeService scope, AuthService auth, PasswordEncoder encoder, TwoFactorService twoFactor, TwoFactorResetService twoFactorReset, Env env) {
    this.users = users; this.nodes = nodes; this.personnel = personnel; this.sessions = sessions; this.em = em; this.audit = audit;
    this.scope = scope; this.auth = auth; this.encoder = encoder; this.twoFactor = twoFactor; this.twoFactorReset = twoFactorReset; this.env = env;
  }

  public record CreateDto(@NotBlank @Email @Size(max = 200) String email, @NotNull @Size(min = 2, max = 120) String fullName,
                          @NotNull @Pattern(regexp = ROLES, message = "invalid role") String role, @NotNull UUID scopeNodeId,
                          @NotNull @Size(min = 12, max = 200, message = "password must be 12-200 characters") String password, UUID personnelId) {}
  public record ReasonDto(@Size(max = 300) String reason) {}
  public record ResetDto(@NotBlank @Size(min = 3, max = 300, message = "Give a short reason (3-300 characters)") String reason,
                         @Size(max = 200) String password, @Pattern(regexp = AuthController.CODE, message = "code must be 6 digits") String code) {}
  public record ActiveDto(@NotNull Boolean active, @Size(max = 300) String reason) {}

  static Map<String, Object> safe(AppUser u) {
    return map("id", u.id, "email", u.email, "fullName", u.fullName, "role", u.role, "scopeNodeId", u.scopeNodeId, "totpEnabled", u.totpEnabled, "totpResetPending", !u.totpEnabled && u.totpResetAt != null, "hasPendingSecret", !u.totpEnabled && u.totpSecretEnc != null,
        "active", u.active, "lockedUntil", u.lockedUntil, "lastLoginAt", u.lastLoginAt, "createdAt", u.createdAt);
  }

  private record Target(AppUser user, OrgNode node) {}

  private Target target(AuthUser admin, UUID id) {
    AppUser t = users.findById(id).orElseThrow(() -> ApiException.notFound("User not found"));
    OrgNode n = nodes.findById(t.scopeNodeId).orElseThrow();
    if (!admin.is("SUPER_ADMIN")) {
      scope.check(scope.accessFor(admin), n.path);
      if (AuthUser.RANK.get(t.role) <= AuthUser.RANK.get(admin.role())) throw ApiException.forbidden("You can only manage junior roles");
    }
    return new Target(t, n);
  }

  @GetMapping
  public List<Map<String, Object>> list(@AuthenticationPrincipal AuthUser u) {
    if (!u.is(MANAGERS) && !u.is("AUDITOR")) throw ApiException.forbidden("Your role cannot do this");
    boolean all = u.is("SUPER_ADMIN", "AUDITOR");
    String q = "select u from AppUser u where u.email not like 'former-pilot-%@invalid.local'" + (all ? "" : " and u.scopeNodeId in (select n.id from OrgNode n where n.path like :pat)") + " order by u.fullName";
    var query = em.createQuery(q, AppUser.class).setMaxResults(1000);
    if (!all) query.setParameter("pat", u.scopePath() + "%");
    List<AppUser> rows = query.getResultList();
    Map<UUID, OrgNode> nm = new HashMap<>();
    nodes.findAllById(rows.stream().map(r -> r.scopeNodeId).distinct().toList()).forEach(n -> nm.put(n.id, n));
    Map<UUID, DeviceSession> live = new HashMap<>();
    if (!rows.isEmpty()) em.createQuery("select s from DeviceSession s where s.revokedAt is null and s.expiresAt > :now and s.userId in :ids", DeviceSession.class)
        .setParameter("now", Instant.now()).setParameter("ids", rows.stream().map(r -> r.id).toList()).getResultList().forEach(s -> live.putIfAbsent(s.userId, s));
    List<Map<String, Object>> out = new ArrayList<>();
    for (AppUser a : rows) {
      Map<String, Object> m = safe(a);
      OrgNode n = nm.get(a.scopeNodeId);
      m.put("canReset2fa", u.is(MANAGERS) && !a.id.equals(u.id()) && (a.totpEnabled || a.totpSecretEnc != null || a.totpResetAt != null)
          && (u.is("SUPER_ADMIN") || AuthUser.RANK.get(a.role) > AuthUser.RANK.get(u.role())));
      m.put("scopeNode", n == null ? null : map("name", n.name, "type", n.type));
      DeviceSession s = live.get(a.id);
      m.put("activeDevice", s == null ? null : map("deviceLabel", s.deviceLabel, "lastSeenAt", s.lastSeenAt));
      out.add(m);
    }
    return out;
  }

  @PostMapping @Transactional
  public Map<String, Object> create(@AuthenticationPrincipal AuthUser admin, @Valid @RequestBody CreateDto d) {
    admin.require(MANAGERS);
    if (!admin.is("SUPER_ADMIN") && AuthUser.RANK.get(d.role()) <= AuthUser.RANK.get(admin.role())) throw ApiException.forbidden("You can only create junior roles");
    if ("AUDITOR".equals(d.role()) && !admin.is("SUPER_ADMIN")) throw ApiException.forbidden("Only Super Admin appoints auditors");
    OrgNode node = nodes.findById(d.scopeNodeId()).orElseThrow(() -> ApiException.notFound("Scope node not found"));
    if (!admin.is("SUPER_ADMIN")) scope.check(scope.accessFor(admin), node.path);
    String email = d.email().toLowerCase().trim();
    if (users.findByEmail(email).isPresent()) throw ApiException.conflict("Email already registered");
    Personnel p = null;
    if (d.personnelId() != null) {
      p = personnel.findById(d.personnelId()).orElseThrow(() -> ApiException.notFound("Personnel not found"));
      if (p.userId != null) throw ApiException.bad("Personnel already has an account (one account per person)");
    }
    AppUser u = new AppUser();
    u.id = UUID.randomUUID(); u.email = email; u.fullName = d.fullName().trim(); u.role = d.role(); u.scopeNodeId = node.id; u.passwordHash = encoder.encode(d.password());
    users.saveAndFlush(u);
    if (p != null) { p.userId = u.id; personnel.save(p); }
    audit.record(new AuditService.Entry("user.created").actor(admin).target("User", u.id).scope(node.path)
        .data("email", email, "role", d.role(), "scopeNodeId", node.id, "personnelId", d.personnelId()));
    return safe(u);
  }

  @PostMapping("/{id}/force-logout")
  public Map<String, Object> forceLogout(@AuthenticationPrincipal AuthUser admin, @PathVariable UUID id, @Valid @RequestBody(required = false) ReasonDto d) {
    admin.require(MANAGERS);
    target(admin, id);
    return auth.forceLogout(admin, id, d == null ? null : d.reason());
  }

  @PostMapping("/{id}/active") @Transactional
  public Map<String, Object> setActive(@AuthenticationPrincipal AuthUser admin, @PathVariable UUID id, @Valid @RequestBody ActiveDto d) {
    admin.require(MANAGERS);
    Target t = target(admin, id);
    if (t.user().id.equals(admin.id())) throw ApiException.bad("You cannot disable yourself");
    t.user().active = d.active(); t.user().updatedAt = Instant.now();
    users.save(t.user());
    if (!d.active()) sessions.revokeAll(id, Instant.now(), "account_disabled");
    audit.record(new AuditService.Entry(d.active() ? "user.enabled" : "user.disabled").actor(admin).target("User", id).scope(t.node().path).reason(d.reason()));
    return map("ok", true);
  }

  @PostMapping("/{id}/unlock")
  public Map<String, Object> unlock(@AuthenticationPrincipal AuthUser admin, @PathVariable UUID id) {
    admin.require(MANAGERS);
    Target t = target(admin, id);
    t.user().lockedUntil = null; t.user().failedLogins = 0; t.user().updatedAt = Instant.now();
    users.save(t.user());
    audit.record(new AuditService.Entry("user.unlocked").actor(admin).target("User", id).scope(t.node().path));
    return map("ok", true);
  }

  /** Lost authenticator: Super Admin, or a strictly more senior role whose scope covers the user. Never yourself or a peer. */
  @PostMapping("/{id}/2fa/reset")
  public Map<String, Object> resetTotp(@AuthenticationPrincipal AuthUser admin, @PathVariable UUID id, @Valid @RequestBody ResetDto d, HttpServletRequest req) {
    admin.require(MANAGERS);
    if (admin.id().equals(id)) throw ApiException.forbidden("You cannot reset your own two-step login");
    Target t = target(admin, id);
    return twoFactorReset.reset(admin, t.user(), t.node().path, d.reason().trim(), d.password(), d.code(),
        new AuthService.ClientCtx(ClientIp.of(req, env.trustProxyHops), req.getHeader("User-Agent"), req.getHeader("X-Device-Id"), null));
  }
}
