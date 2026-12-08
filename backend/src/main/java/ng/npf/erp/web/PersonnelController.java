package ng.npf.erp.web;

import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import ng.npf.erp.common.AuthUser;
import ng.npf.erp.service.PersonnelService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.*;

@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@RestController
@RequestMapping("/personnel")
public class PersonnelController {
  private static final String[] MANAGERS = {"SUPER_ADMIN", "ZONE_ADMIN", "COMMAND_ADMIN", "AREA_ADMIN", "DPO", "UNIT_HEAD"};
  private final PersonnelService svc;
  public PersonnelController(PersonnelService svc) { this.svc = svc; }

  public record NokDto(@NotNull @Size(min = 1, max = 120) String name, @NotNull @Size(min = 1, max = 60) String relationship, @NotNull @Size(min = 5, max = 30) String phone) {
    Map<String, Object> toMap() { Map<String, Object> m = new LinkedHashMap<>(); m.put("name", name); m.put("relationship", relationship); m.put("phone", phone); return m; }
  }
  public record CreateDto(@NotNull @Size(min = 2, max = 30) String forceNumber, @NotNull @Size(min = 2, max = 120) String fullName, @NotNull @Size(min = 2, max = 60) String rank,
                          @NotNull UUID orgNodeId, @Size(max = 80) String postingRef, @Size(max = 30) String operationalPhone, @Size(max = 3) List<@Valid NokDto> nextOfKin) {}
  public record NokListDto(@NotNull @Size(max = 3) List<@Valid NokDto> nextOfKin) {}
  public record ReasonDto(@NotNull @Size(min = 5, max = 300) String reason) {}
  public record TransferDto(@NotNull UUID toNodeId, @NotNull @Size(min = 2, max = 80) String postingRef) {}
  public record LocationDto(@NotNull @DecimalMin("-90") @DecimalMax("90") Double lat, @NotNull @DecimalMin("-180") @DecimalMax("180") Double lng, Double accuracy) {}

  static List<Map<String, Object>> noks(List<NokDto> l) { return l == null ? List.of() : l.stream().map(NokDto::toMap).toList(); }

  @GetMapping public List<Map<String, Object>> list(@AuthenticationPrincipal AuthUser u, @RequestParam(required = false) UUID nodeId) { return svc.list(u, nodeId); }

  @PostMapping public Map<String, Object> create(@AuthenticationPrincipal AuthUser u, @Valid @RequestBody CreateDto d) {
    u.require(MANAGERS);
    return svc.create(u, d.forceNumber(), d.fullName(), d.rank(), d.orgNodeId(), d.postingRef(), d.operationalPhone(), noks(d.nextOfKin()));
  }
  @PostMapping("/{id}/transfer") public Map<String, Object> transfer(@AuthenticationPrincipal AuthUser u, @PathVariable UUID id, @Valid @RequestBody TransferDto d) {
    u.require("SUPER_ADMIN", "ZONE_ADMIN", "COMMAND_ADMIN", "AREA_ADMIN", "DPO");
    return svc.transfer(u, id, d.toNodeId(), d.postingRef());
  }
  @PutMapping("/{id}/next-of-kin") public Map<String, Object> setNok(@AuthenticationPrincipal AuthUser u, @PathVariable UUID id, @Valid @RequestBody NokListDto d) {
    u.require(MANAGERS);
    return svc.setNextOfKin(u, id, noks(d.nextOfKin()));
  }
  @PostMapping("/{id}/next-of-kin/view") public Map<String, Object> viewNok(@AuthenticationPrincipal AuthUser u, @PathVariable UUID id, @Valid @RequestBody ReasonDto d) {
    return svc.readNextOfKin(u, id, d.reason());
  }
  @GetMapping("/{id}/location") public Map<String, Object> location(@AuthenticationPrincipal AuthUser u, @PathVariable UUID id) { return svc.readLocation(u, id); }
  @PostMapping("/me/location") public Map<String, Object> myLocation(@AuthenticationPrincipal AuthUser u, @Valid @RequestBody LocationDto d) {
    u.require("OFFICER", "UNIT_HEAD", "DPO");
    return svc.reportOwnLocation(u, d.lat(), d.lng(), d.accuracy());
  }
}
