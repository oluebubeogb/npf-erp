package ng.npf.erp.web;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import ng.npf.erp.common.ApiException;
import ng.npf.erp.common.AuthUser;
import ng.npf.erp.service.PartnerIntakeService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
public class PartnerIntakeController {
  private final PartnerIntakeService service;
  public PartnerIntakeController(PartnerIntakeService service) { this.service = service; }

  public record CreateClientDto(@NotBlank @Size(max = 120) String name,
      @NotBlank @Pattern(regexp = "^[A-Za-z0-9_-]{2,40}$") String clientCode, @NotNull UUID scopeNodeId) {}
  public record ActiveDto(@NotNull Boolean active) {}
  public record IncidentDto(@NotBlank @Size(max = 120) String externalIncidentId,
      @NotBlank @Pattern(regexp = "^(SECURITY|CRASH|MEDICAL|FIRE|MISSING_PERSON|OTHER)$") String category,
      @NotBlank @Pattern(regexp = "^(LOW|MEDIUM|HIGH|CRITICAL)$") String severity,
      @NotBlank @Size(min = 3, max = 2000) String description,
      @DecimalMin("-90") @DecimalMax("90") Double latitude,
      @DecimalMin("-180") @DecimalMax("180") Double longitude,
      Boolean locationEstimated, @Size(max = 300) String address) {}

  @GetMapping("/integrations/clients")
  public List<Map<String,Object>> clients(@AuthenticationPrincipal AuthUser u) { u.require("SUPER_ADMIN"); return service.listClients(); }

  @PostMapping("/integrations/clients")
  public ResponseEntity<Map<String,Object>> create(@AuthenticationPrincipal AuthUser u, @Valid @RequestBody CreateClientDto d) {
    u.require("SUPER_ADMIN"); return ResponseEntity.status(HttpStatus.CREATED).body(service.createClient(u, d.name(), d.clientCode(), d.scopeNodeId()));
  }

  @PostMapping("/integrations/clients/{id}/rotate")
  public Map<String,Object> rotate(@AuthenticationPrincipal AuthUser u, @PathVariable UUID id) { u.require("SUPER_ADMIN"); return service.rotate(u, id); }

  @PutMapping("/integrations/clients/{id}/active")
  public Map<String,Object> active(@AuthenticationPrincipal AuthUser u, @PathVariable UUID id, @Valid @RequestBody ActiveDto d) { u.require("SUPER_ADMIN"); return service.setActive(u, id, d.active()); }

  @PostMapping("/integrations/v1/incidents")
  public ResponseEntity<Map<String,Object>> incident(@RequestHeader(value="Authorization", required=false) String authorization, @Valid @RequestBody IncidentDto d) {
    String token = authorization != null && authorization.startsWith("Bearer ") ? authorization.substring(7) : null;
    if ((d.latitude() == null) != (d.longitude() == null)) throw ApiException.bad("latitude and longitude must be sent together");
    if (d.latitude() == null && (d.address() == null || d.address().isBlank())) throw ApiException.bad("Provide latitude/longitude or an address");
    if (d.latitude() != null && d.address() != null && d.address().length() > 300) throw ApiException.bad("address is too long");
    String priority = switch (d.severity()) { case "CRITICAL" -> "P1"; case "HIGH" -> "P2"; case "MEDIUM" -> "P3"; default -> "P4"; };
    Map<String,Object> result = service.accept(token, d.externalIncidentId(), d.category(), priority, d.description(), d.latitude(), d.longitude(), d.locationEstimated(), d.address());
    return ResponseEntity.status(Boolean.TRUE.equals(result.get("duplicate")) ? HttpStatus.OK : HttpStatus.CREATED).body(result);
  }
}
