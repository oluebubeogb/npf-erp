package ng.npf.erp.web;

import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import ng.npf.erp.common.*;
import ng.npf.erp.service.AuthService;
import ng.npf.erp.service.PlatformService;
import ng.npf.erp.service.TwoFactorService;
import org.springframework.http.ResponseCookie;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.Map;

@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@RestController
@RequestMapping("/auth")
public class AuthController {
  static final String COOKIE = "npf_rt";
  /** Six digits; apps show them as "123 456", so spaces, dashes and NBSP are allowed and stripped server-side. */
  static final String CODE = "^[0-9 \\u00a0-]{6,14}$";
  static final String DEVICE = "^[A-Za-z0-9._:-]{8,128}$";
  private final AuthService auth; private final PlatformService platform; private final Env env; private final TwoFactorService twoFactor;
  public AuthController(AuthService auth, PlatformService platform, Env env, TwoFactorService twoFactor) { this.auth = auth; this.platform = platform; this.env = env; this.twoFactor = twoFactor; }

  public record LoginDto(@NotBlank @Email @Size(max = 200) String email, @NotBlank @Size(max = 200) String password,
                         @NotNull @Pattern(regexp = DEVICE, message = "deviceId must be 8-128 chars [A-Za-z0-9._:-]") String deviceId,
                         @Size(max = 120) String deviceLabel, @Pattern(regexp = CODE, message = "totp must be 6 digits") String totp,
                         @Size(max = 20) String recoveryCode) {}
  public record EnrolDto(@NotBlank String enrolToken, Boolean restart) {}
  public record ActivateDto(@NotBlank String enrolToken, @NotNull @Pattern(regexp = CODE, message = "code must be 6 digits") String code) {}
  public record CodeDto(@NotNull @Pattern(regexp = CODE, message = "code must be 6 digits") String code) {}
  public record RefreshDto(String refreshToken, @Pattern(regexp = DEVICE) String deviceId, Boolean web) {}

  private void cookie(HttpServletResponse res, String value, long maxAge) {
    res.addHeader("Set-Cookie", ResponseCookie.from(COOKIE, value).httpOnly(true).secure(env.cookieSecure).sameSite("Strict").path("/").maxAge(maxAge).build().toString());
  }

  /** Web clients (X-Client: web) get the refresh token only as an httpOnly cookie; mobile gets it in the body. */
  private Map<String, Object> shape(HttpServletRequest req, HttpServletResponse res, Map<String, Object> r) {
    if (r.get("refreshToken") != null && "web".equals(req.getHeader("X-Client"))) {
      cookie(res, (String) r.get("refreshToken"), env.refreshTtlDays * 86400L);
      Map<String, Object> out = new LinkedHashMap<>(r); out.remove("refreshToken"); return out;
    }
    return r;
  }

  @PostMapping("/login")
  public Map<String, Object> login(@Valid @RequestBody LoginDto dto, HttpServletRequest req, HttpServletResponse res) {
    var r = auth.login(dto.email(), dto.password(), dto.totp(), dto.recoveryCode(),
        new AuthService.ClientCtx(ClientIp.of(req, env.trustProxyHops), req.getHeader("User-Agent"), dto.deviceId(), dto.deviceLabel()));
    return shape(req, res, r);
  }

  @PostMapping("/totp/enrol")
  public Map<String, Object> enrol(@Valid @RequestBody EnrolDto dto) { return auth.beginEnrol(dto.enrolToken(), Boolean.TRUE.equals(dto.restart())); }

  @PostMapping("/totp/activate")
  public Map<String, Object> activate(@Valid @RequestBody ActivateDto dto, HttpServletRequest req, HttpServletResponse res) {
    String device = ClientIp.deviceId(req);
    if (device == null) throw ApiException.bad("X-Device-Id header required");
    return shape(req, res, auth.activateTotp(dto.enrolToken(), dto.code(), new AuthService.ClientCtx(ClientIp.of(req, env.trustProxyHops), req.getHeader("User-Agent"), device, null)));
  }

  @PostMapping("/refresh")
  public Map<String, Object> refresh(@Valid @RequestBody(required = false) RefreshDto dto, HttpServletRequest req, HttpServletResponse res) {
    String token = dto != null && dto.refreshToken() != null && !dto.refreshToken().isEmpty() ? dto.refreshToken() : null;
    if (token == null && req.getCookies() != null) for (Cookie c : req.getCookies()) if (COOKIE.equals(c.getName())) token = c.getValue();
    String device = ClientIp.deviceId(req);
    if (device == null && dto != null) device = dto.deviceId();
    if (token == null || device == null) throw ApiException.bad("Refresh token and device id required");
    return shape(req, res, auth.refresh(token, device, ClientIp.of(req, env.trustProxyHops)));
  }

  @PostMapping("/logout")
  public Map<String, Object> logout(@AuthenticationPrincipal AuthUser u, HttpServletResponse res) {
    cookie(res, "", 0);
    return auth.logout(u);
  }

  @GetMapping("/me")
  public Map<String, Object> me(@AuthenticationPrincipal AuthUser u) {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("user", u); m.put("platform", platform.state(u));
    return m;
  }

  @GetMapping("/sessions")
  public Map<String, Object> sessions(@AuthenticationPrincipal AuthUser u) { return auth.sessions(u); }

  // ---- two-step login for the signed-in user (Security page) ----
  @GetMapping("/2fa") public Map<String, Object> twoFactorStatus(@AuthenticationPrincipal AuthUser u) { return twoFactor.status(u); }
  @PostMapping("/2fa/setup") public Map<String, Object> twoFactorSetup(@AuthenticationPrincipal AuthUser u, @RequestParam(defaultValue = "false") boolean restart) { return twoFactor.setup(u, restart); }
  @PostMapping("/2fa/confirm") public Map<String, Object> twoFactorConfirm(@AuthenticationPrincipal AuthUser u, @Valid @RequestBody CodeDto d) { return twoFactor.confirm(u, d.code()); }
  @PostMapping("/2fa/recovery-codes") public Map<String, Object> recoveryCodes(@AuthenticationPrincipal AuthUser u, @Valid @RequestBody CodeDto d) { return twoFactor.regenerate(u, d.code()); }
}
