package ng.npf.erp.web;

import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import ng.npf.erp.common.AuthUser;
import ng.npf.erp.domain.Domain.OrgNode;
import ng.npf.erp.service.HierarchyService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@RestController
@RequestMapping("/hierarchy")
public class HierarchyController {
  static final String TYPES = "^(FORCE_HQ|ZONE|STATE_COMMAND|FCT_COMMAND|AREA_COMMAND|DIVISION|POST|UNIT|SPECIAL_FORMATION)$";
  private final HierarchyService svc;
  public HierarchyController(HierarchyService svc) { this.svc = svc; }

  public record CreateDto(@NotNull UUID parentId, @NotNull @Pattern(regexp = TYPES, message = "invalid type") String type,
                          @NotNull @Size(min = 2, max = 120) String name, @NotNull @Pattern(regexp = "^[A-Za-z0-9-]{2,40}$", message = "code must be 2-40 letters, digits or -") String code,
                          @Size(max = 120) String operationsManagerName, @Size(max = 40) String operationsManagerPhone) {}
  public record RenameDto(@Size(min = 2, max = 120) String name, @Pattern(regexp = "^[A-Za-z0-9-]{2,40}$", message = "code must be 2-40 letters, digits or -") String code,
                          @Size(max = 120) String operationsManagerName, @Size(max = 40) String operationsManagerPhone) {}

  @GetMapping public List<OrgNode> tree(@AuthenticationPrincipal AuthUser u) { return svc.tree(u); }

  @PostMapping public OrgNode create(@AuthenticationPrincipal AuthUser u, @Valid @RequestBody CreateDto d) {
    u.require("SUPER_ADMIN", "ZONE_ADMIN", "COMMAND_ADMIN", "AREA_ADMIN", "DPO");
    return svc.create(u, d.parentId(), d.type(), d.name(), d.code(), d.operationsManagerName(), d.operationsManagerPhone());
  }

  @PatchMapping("/{id}") public OrgNode rename(@AuthenticationPrincipal AuthUser u, @PathVariable UUID id, @Valid @RequestBody RenameDto d) {
    u.require("SUPER_ADMIN", "ZONE_ADMIN", "COMMAND_ADMIN", "AREA_ADMIN");
    return svc.update(u, id, d.name(), d.code(), d.operationsManagerName(), d.operationsManagerPhone());
  }
}
