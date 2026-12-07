package ng.npf.erp.web;

import ng.npf.erp.common.AuthUser;
import ng.npf.erp.service.SearchService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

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
}
