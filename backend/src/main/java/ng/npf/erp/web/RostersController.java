package ng.npf.erp.web;

import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import ng.npf.erp.common.ApiException;
import ng.npf.erp.common.AuthUser;
import ng.npf.erp.service.RostersService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.*;

@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@RestController
@RequestMapping("/rosters")
public class RostersController {
  private static final String[] EDITORS = {"SUPER_ADMIN", "COMMAND_ADMIN", "AREA_ADMIN", "DPO", "UNIT_HEAD"};
  private final RostersService svc;
  public RostersController(RostersService svc) { this.svc = svc; }

  public record CreateDto(@NotNull UUID orgNodeId, @NotNull UUID personnelId,
                          @NotNull @Pattern(regexp = "^(DUTY_DESK|RESPONDER|SUPERVISOR)$", message = "role must be DUTY_DESK, RESPONDER or SUPERVISOR") String role,
                          @NotBlank String startsAt, @NotBlank String endsAt) {}

  static Instant time(String s, String field) {
    if (s == null || s.isBlank()) return null;
    try { return Instant.parse(s); } catch (Exception e) {
      try { return OffsetDateTime.parse(s).toInstant(); } catch (Exception e2) { throw ApiException.bad(field + " must be an ISO 8601 date string"); }
    }
  }

  @GetMapping("/shifts") public List<Map<String, Object>> list(@AuthenticationPrincipal AuthUser u, @RequestParam(required = false) UUID nodeId,
                                                              @RequestParam(required = false) String from, @RequestParam(required = false) String to) {
    return svc.list(u, nodeId, time(from, "from"), time(to, "to"));
  }
  @GetMapping("/on-duty") public List<Map<String, Object>> onDuty(@AuthenticationPrincipal AuthUser u, @RequestParam(required = false) UUID nodeId) {
    Instant now = Instant.now();
    return svc.list(u, nodeId, now, now);
  }
  @PostMapping("/shifts") public Map<String, Object> create(@AuthenticationPrincipal AuthUser u, @Valid @RequestBody CreateDto d) {
    u.require(EDITORS);
    return svc.create(u, d.orgNodeId(), d.personnelId(), d.role(), time(d.startsAt(), "startsAt"), time(d.endsAt(), "endsAt"));
  }
  @PostMapping("/shifts/{id}/end") public Map<String, Object> end(@AuthenticationPrincipal AuthUser u, @PathVariable UUID id) {
    u.require(EDITORS);
    return svc.end(u, id);
  }
}
