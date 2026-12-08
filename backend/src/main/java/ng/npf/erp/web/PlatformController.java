package ng.npf.erp.web;

import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import ng.npf.erp.common.AuthUser;
import ng.npf.erp.service.PlatformService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@RestController
@RequestMapping("/platform")
public class PlatformController {
  private final PlatformService svc;
  public PlatformController(PlatformService svc) { this.svc = svc; }

  public record ModeDto(@NotNull @Pattern(regexp = "^(DIRECT|AUDITED)$", message = "mode must be DIRECT or AUDITED") String mode, @Size(max = 500) String reason) {}
  public record MinutesDto(@NotNull @Min(5) @Max(720) Integer zoneSessionMinutes) {}
  public record EnterZoneDto(@NotNull UUID zoneId, @Size(max = 500) String reason, Boolean emergency) {}
  public record ReasonDto(@NotNull @Size(min = 10, max = 500) String reason) {}
  public record AttributionDto(@Size(max = 2000) String html) {}
  public record ReviewDto(@Size(max = 500) String note) {}

  /** Mode is visible to every signed-in user (shown in the UI header). */
  @GetMapping("/state") public Map<String, Object> state(@AuthenticationPrincipal AuthUser u) { return svc.state(u); }

  @PutMapping("/mode") public Map<String, Object> mode(@AuthenticationPrincipal AuthUser u, @Valid @RequestBody ModeDto d) { return svc.setMode(u, d.mode(), d.reason()); }

  @PutMapping("/settings") public Map<String, Object> settings(@AuthenticationPrincipal AuthUser u, @Valid @RequestBody MinutesDto d) { return svc.setZoneMinutes(u, d.zoneSessionMinutes()); }

  /** Any signed-in user reads it (every map shows it); only the Super Admin edits it. */
  @GetMapping("/map-attribution") public Map<String, Object> attribution() { return svc.mapAttribution(); }
  @PutMapping("/map-attribution") public Map<String, Object> setAttribution(@AuthenticationPrincipal AuthUser u, @Valid @RequestBody AttributionDto d) { return svc.setMapAttribution(u, d.html()); }

  @GetMapping("/zone-sessions") public List<Map<String, Object>> list(@AuthenticationPrincipal AuthUser u) { u.require("SUPER_ADMIN", "AUDITOR"); return svc.list(); }

  @PostMapping("/zone-sessions") public Map<String, Object> enter(@AuthenticationPrincipal AuthUser u, @Valid @RequestBody EnterZoneDto d) {
    return svc.enterZone(u, d.zoneId(), d.reason(), Boolean.TRUE.equals(d.emergency()));
  }
  @PostMapping("/zone-sessions/{id}/exit") public Map<String, Object> exit(@AuthenticationPrincipal AuthUser u, @PathVariable UUID id) { u.require("SUPER_ADMIN"); return svc.exitZone(u, id); }
  @PostMapping("/zone-sessions/{id}/reason") public Map<String, Object> reason(@AuthenticationPrincipal AuthUser u, @PathVariable UUID id, @Valid @RequestBody ReasonDto d) {
    u.require("SUPER_ADMIN"); return svc.recordEmergencyReason(u, id, d.reason());
  }
  @PostMapping("/zone-sessions/{id}/review") public Map<String, Object> review(@AuthenticationPrincipal AuthUser u, @PathVariable UUID id, @Valid @RequestBody(required = false) ReviewDto d) {
    return svc.review(u, id, d == null ? null : d.note());
  }
}
