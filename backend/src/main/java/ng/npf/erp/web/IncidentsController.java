package ng.npf.erp.web;

import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import ng.npf.erp.common.AuthUser;
import ng.npf.erp.domain.Domain.Incident;
import ng.npf.erp.service.IncidentsService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.*;

@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@RestController
@RequestMapping("/incidents")
public class IncidentsController {
  private static final String[] INTAKE = {"SUPER_ADMIN", "ZONE_ADMIN", "COMMAND_ADMIN", "AREA_ADMIN", "DPO", "UNIT_HEAD", "DISPATCHER", "OFFICER"};
  private static final String[] ROUTERS = {"SUPER_ADMIN", "ZONE_ADMIN", "COMMAND_ADMIN", "AREA_ADMIN", "DISPATCHER"};
  private static final String[] SUPERVISORS = {"SUPER_ADMIN", "ZONE_ADMIN", "COMMAND_ADMIN", "AREA_ADMIN", "DPO", "UNIT_HEAD", "DISPATCHER"};
  static final String STATUS = "^(RECEIVED|UNDER_TRIAGE|ROUTED|AWAITING_ACK|ACKNOWLEDGED|ASSIGNED|EN_ROUTE|ON_SCENE|RESOLVED|CLOSED|DUPLICATE|CANCELLED|FALSE_REPORT|UNABLE_TO_RESPOND)$";
  private final IncidentsService svc;
  public IncidentsController(IncidentsService svc) { this.svc = svc; }

  public record CreateDto(@NotNull @Size(min = 2, max = 80) String category, @NotNull @Pattern(regexp = "^P[1-4]$", message = "priority must be P1-P4") String priority,
                          @NotNull @Size(min = 3, max = 2000) String description, @DecimalMin("-90") @DecimalMax("90") Double lat, @DecimalMin("-180") @DecimalMax("180") Double lng,
                          Boolean locationEstimated, @Size(max = 300) String address) {}
  public record LocationDto(@NotNull @DecimalMin("-90") @DecimalMax("90") Double lat, @NotNull @DecimalMin("-180") @DecimalMax("180") Double lng,
                            @NotNull Boolean locationEstimated, @Size(max = 300) String address) {}
  public record RouteDto(@NotNull UUID stationId, @Size(max = 500) String overrideReason) {}
  public record AssignDto(@NotNull @Size(min = 1, max = 20) List<@NotNull UUID> personnelIds) {}
  public record RespondDto(@NotNull Boolean accept, @Size(max = 500) String reason) {}
  public record StatusDto(@NotNull @Pattern(regexp = STATUS, message = "invalid status") String status, @Size(max = 500) String reason, @Size(max = 60) String outcomeCode) {}
  public record NoteDto(@NotNull @Size(min = 1, max = 2000) String note) {}

  /** List with optional drill-down filters: priority (P1..P4), category, station (station id), scope (org node id),
   *  escalated=true, acked=true (acknowledged incidents routed in the last 7 days), status=open for all open statuses. */
  @GetMapping public List<Map<String, Object>> list(@AuthenticationPrincipal AuthUser u, @RequestParam(required = false) String status, @RequestParam(required = false) String open,
      @RequestParam(required = false) String priority, @RequestParam(required = false) String category, @RequestParam(required = false) UUID station,
      @RequestParam(required = false) UUID scope, @RequestParam(required = false) String escalated, @RequestParam(required = false) String acked) {
    var f = new IncidentsService.ListFilter(priority, category, station, scope, "true".equals(escalated), "true".equals(acked));
    return svc.list(u, status == null || status.isEmpty() || "open".equals(status) ? null : status, "true".equals(open) || "open".equals(status), f);
  }
  @GetMapping("/{id}") public Map<String, Object> detail(@AuthenticationPrincipal AuthUser u, @PathVariable UUID id) { return svc.detail(u, id); }
  @PostMapping public Map<String, Object> create(@AuthenticationPrincipal AuthUser u, @Valid @RequestBody CreateDto d) {
    u.require(INTAKE);
    return svc.create(u, d.category(), d.priority(), d.description(), d.lat(), d.lng(), d.locationEstimated(), d.address(), null);
  }
  @GetMapping("/{id}/suggestions") public List<Map<String, Object>> suggest(@AuthenticationPrincipal AuthUser u, @PathVariable UUID id) { return svc.suggest(u, id); }
  @PostMapping("/{id}/location") public Incident location(@AuthenticationPrincipal AuthUser u, @PathVariable UUID id, @Valid @RequestBody LocationDto d) {
    u.require(ROUTERS);
    return svc.updateLocation(u, id, d.lat(), d.lng(), d.locationEstimated(), d.address());
  }
  @PostMapping("/{id}/route") public Incident route(@AuthenticationPrincipal AuthUser u, @PathVariable UUID id, @Valid @RequestBody RouteDto d) {
    u.require(ROUTERS);
    return svc.route(u, id, d.stationId(), d.overrideReason());
  }
  @PostMapping("/{id}/acknowledge") public Incident acknowledge(@AuthenticationPrincipal AuthUser u, @PathVariable UUID id) { return svc.acknowledge(u, id); }
  @PostMapping("/{id}/assign") public Map<String, Object> assign(@AuthenticationPrincipal AuthUser u, @PathVariable UUID id, @Valid @RequestBody AssignDto d) {
    u.require(SUPERVISORS);
    return svc.assign(u, id, d.personnelIds());
  }
  @PostMapping("/{id}/assignments/{aid}/respond") public Map<String, Object> respond(@AuthenticationPrincipal AuthUser u, @PathVariable UUID id, @PathVariable UUID aid, @Valid @RequestBody RespondDto d) {
    return svc.respond(u, id, aid, d.accept(), d.reason());
  }
  @PostMapping("/{id}/status") public Incident status(@AuthenticationPrincipal AuthUser u, @PathVariable UUID id, @Valid @RequestBody StatusDto d) {
    return svc.changeStatus(u, id, d.status(), d.reason(), d.outcomeCode());
  }
  @PostMapping("/{id}/notes") public Map<String, Object> note(@AuthenticationPrincipal AuthUser u, @PathVariable UUID id, @Valid @RequestBody NoteDto d) { return svc.addNote(u, id, d.note()); }
}
