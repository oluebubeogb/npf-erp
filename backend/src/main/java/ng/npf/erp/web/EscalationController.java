package ng.npf.erp.web;

import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import ng.npf.erp.common.AuthUser;
import ng.npf.erp.domain.Domain.EscalationRule;
import ng.npf.erp.service.EscalationService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@RestController
@RequestMapping("/escalation")
public class EscalationController {
  private final EscalationService svc;
  public EscalationController(EscalationService svc) { this.svc = svc; }

  public record RuleDto(@NotNull @Pattern(regexp = "^P[1-4]$", message = "priority must be P1-P4") String priority, @NotNull @Min(1) @Max(10) Integer level,
                        @NotNull @Min(10) @Max(86400) Integer afterSeconds,
                        @NotNull @Pattern(regexp = "^(STATION|AREA_COMMAND|STATE_COMMAND|ZONE|FORCE_HQ)$", message = "invalid target") String target, Boolean active) {}
  public record RulesDto(@NotNull @Size(max = 40) List<@Valid RuleDto> rules) {}

  @GetMapping("/rules") public List<EscalationRule> list() { return svc.list(); }

  @PutMapping("/rules") public List<EscalationRule> replace(@AuthenticationPrincipal AuthUser u, @Valid @RequestBody RulesDto d) {
    u.require("SUPER_ADMIN", "ZONE_ADMIN", "COMMAND_ADMIN");
    return svc.replace(u, d.rules().stream().map(r -> new EscalationService.Rule(r.priority(), r.level(), r.afterSeconds(), r.target(), r.active())).toList());
  }
}
