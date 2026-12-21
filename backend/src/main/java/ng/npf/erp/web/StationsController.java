package ng.npf.erp.web;

import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import ng.npf.erp.common.AuthUser;
import ng.npf.erp.service.StationsService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@RestController
@RequestMapping("/stations")
public class StationsController {
  private static final String[] EDITORS = {"SUPER_ADMIN", "ZONE_ADMIN", "COMMAND_ADMIN", "AREA_ADMIN", "DPO"};
  private final StationsService svc;
  public StationsController(StationsService svc) { this.svc = svc; }

  public record CreateDto(@NotNull UUID parentId, @NotNull @Pattern(regexp = "^(DIVISION|POST|SPECIAL_FORMATION)$", message = "type must be DIVISION, POST or SPECIAL_FORMATION") String type,
                          @NotNull @Size(min = 2, max = 120) String name, @NotNull @Pattern(regexp = "^[A-Za-z0-9-]{2,40}$", message = "officialCode must be 2-40 letters, digits or -") String officialCode,
                          @NotNull @DecimalMin("-90") @DecimalMax("90") Double lat, @NotNull @DecimalMin("-180") @DecimalMax("180") Double lng,
                          @Size(max = 300) String address, @Size(max = 40) String dutyPhone, @Size(max = 120) String operationsManagerName,
                          @Size(max = 40) String operationsManagerPhone, Map<String, Object> aor) {}
  public record UpdateDto(@DecimalMin("-90") @DecimalMax("90") Double lat, @DecimalMin("-180") @DecimalMax("180") Double lng,
                          @Size(max = 300) String address, @Size(max = 40) String dutyPhone, @Size(min = 2, max = 120) String name,
                          @Pattern(regexp = "^[A-Za-z0-9-]{2,40}$", message = "officialCode must be 2-40 letters, digits or -") String officialCode,
                          @Size(max = 120) String operationsManagerName, @Size(max = 40) String operationsManagerPhone, Boolean active) {}
  public record AorDto(Map<String, Object> aor) {}

  @GetMapping public List<Map<String, Object>> list(@AuthenticationPrincipal AuthUser u) { return svc.list(u); }
  @GetMapping("/nearest") public List<Map<String, Object>> nearest(@AuthenticationPrincipal AuthUser u, @RequestParam double lat, @RequestParam double lng, @RequestParam(defaultValue = "5") int limit) {
    return svc.nearest(u, lat, lng, limit);
  }
  @GetMapping("/{id}") public Map<String, Object> get(@AuthenticationPrincipal AuthUser u, @PathVariable UUID id) { return svc.get(u, id); }

  @PostMapping public Map<String, Object> create(@AuthenticationPrincipal AuthUser u, @Valid @RequestBody CreateDto d) {
    u.require(EDITORS);
    return svc.create(u, d.parentId(), d.type(), d.name(), d.officialCode(), d.lat(), d.lng(), d.address(), d.dutyPhone(), d.operationsManagerName(), d.operationsManagerPhone(), d.aor());
  }
  @PatchMapping("/{id}") public Map<String, Object> update(@AuthenticationPrincipal AuthUser u, @PathVariable UUID id, @Valid @RequestBody UpdateDto d) {
    u.require(EDITORS);
    return svc.update(u, id, d.lat(), d.lng(), d.address(), d.dutyPhone(), d.name(), d.officialCode(), d.operationsManagerName(), d.operationsManagerPhone(), d.active());
  }
  /** Independent verification by command (DPOs cannot verify their own station). */
  @PostMapping("/{id}/verify") public Map<String, Object> verify(@AuthenticationPrincipal AuthUser u, @PathVariable UUID id) {
    u.require("SUPER_ADMIN", "ZONE_ADMIN", "COMMAND_ADMIN");
    return svc.verify(u, id);
  }
  @PutMapping("/{id}/aor") public Map<String, Object> aor(@AuthenticationPrincipal AuthUser u, @PathVariable UUID id, @RequestBody AorDto d) {
    u.require(EDITORS);
    return svc.setAor(u, id, d.aor());
  }
}
