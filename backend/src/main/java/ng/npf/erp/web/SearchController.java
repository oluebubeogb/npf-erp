package ng.npf.erp.web;

import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import ng.npf.erp.common.AuthUser;
import ng.npf.erp.service.SearchService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.UUID;

@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@RestController
@RequestMapping("/search")
public class SearchController {
  private final SearchService svc;
  public SearchController(SearchService svc) { this.svc = svc; }

  /** Scope-checked suggestions: q = typed text, terms = synonyms joined by '|', intents = comma list (unacked, escalated, p1, cat:Armed robbery…). */
  @GetMapping({"", "/suggest"})
  public Map<String, Object> suggest(@AuthenticationPrincipal AuthUser u, @RequestParam(required = false) String q,
                                     @RequestParam(required = false) String terms, @RequestParam(required = false) String intents) {
    return svc.suggest(u, q, terms, intents);
  }

  /** Combobox lookup for large pickers (stations, commands, officers, users), scope-checked, with a limit. */
  @GetMapping("/lookup")
  public Map<String, Object> lookup(@AuthenticationPrincipal AuthUser u, @RequestParam(required = false) String type,
                                   @RequestParam(required = false) String q, @RequestParam(required = false) Integer limit,
                                   @RequestParam(required = false) UUID incidentId) {
    return svc.lookup(u, type, q, limit, incidentId);
  }
}
