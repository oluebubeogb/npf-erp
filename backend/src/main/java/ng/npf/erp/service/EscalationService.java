package ng.npf.erp.service;

import ng.npf.erp.common.ApiException;
import ng.npf.erp.common.AuthUser;
import ng.npf.erp.domain.Domain.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.*;

import static ng.npf.erp.service.Notifier.map;

@Service
public class EscalationService {
  public record Rule(String priority, int level, int afterSeconds, String target, Boolean active) {}

  /** Pilot design assumptions only - NOT approved NPF standards. Configure per command after sign-off. */
  public static final List<Rule> DEFAULT_RULES = List.of(
      new Rule("P1", 1, 60, "STATION", true), new Rule("P1", 2, 180, "AREA_COMMAND", true), new Rule("P1", 3, 300, "STATE_COMMAND", true),
      new Rule("P2", 1, 300, "STATION", true), new Rule("P2", 2, 900, "AREA_COMMAND", true),
      new Rule("P3", 1, 900, "STATION", true), new Rule("P3", 2, 3600, "AREA_COMMAND", true),
      new Rule("P4", 1, 3600, "STATION", true));

  private final RuleRepo rules; private final AuditService audit;
  public EscalationService(RuleRepo rules, AuditService audit) { this.rules = rules; this.audit = audit; }

  public List<EscalationRule> list() { return rules.findAllByOrderByPriorityAscLevelAsc(); }

  private static Map<String, Object> strip(EscalationRule r) {
    return map("priority", r.priority, "level", r.level, "afterSeconds", r.afterSeconds, "target", r.target, "active", r.active, "version", r.version);
  }

  /** Replace the active rule set. Each changed rule bumps its version; removed levels are deactivated, never deleted; every change is audited. */
  @Transactional
  public List<EscalationRule> replace(AuthUser u, List<Rule> in) {
    for (String p : List.of("P1", "P2", "P3", "P4")) {
      List<Rule> rs = in.stream().filter(r -> r.priority().equals(p)).sorted(Comparator.comparingInt(Rule::level)).toList();
      for (int i = 0; i < rs.size(); i++) {
        Rule r = rs.get(i);
        if (r.level() != i + 1) throw ApiException.bad(p + ": levels must be 1..n without gaps");
        if (r.afterSeconds() < 10) throw ApiException.bad(p + " L" + r.level() + ": minimum 10 seconds");
        if (i > 0 && r.afterSeconds() <= rs.get(i - 1).afterSeconds()) throw ApiException.bad(p + ": each level must fire later than the one before");
      }
    }
    List<EscalationRule> before = list();
    List<Map<String, Object>> beforeShape = before.stream().map(EscalationService::strip).toList();
    Instant now = Instant.now();
    for (Rule r : in) {
      boolean active = r.active() == null || r.active();
      EscalationRule e = before.stream().filter(b -> b.priority.equals(r.priority()) && b.level == r.level()).findFirst().orElse(null);
      if (e == null) {
        e = new EscalationRule();
        e.id = UUID.randomUUID(); e.priority = r.priority(); e.level = r.level(); e.afterSeconds = r.afterSeconds(); e.target = r.target(); e.active = active;
        e.updatedById = u.id(); e.updatedAt = now;
        rules.save(e);
      } else if (e.afterSeconds != r.afterSeconds() || !e.target.equals(r.target()) || e.active != active) {
        e.afterSeconds = r.afterSeconds(); e.target = r.target(); e.active = active; e.version++; e.updatedById = u.id(); e.updatedAt = now;
        rules.save(e);
      }
    }
    for (EscalationRule b : before) {
      if (b.active && in.stream().noneMatch(r -> r.priority().equals(b.priority) && r.level() == b.level)) {
        b.active = false; b.version++; b.updatedById = u.id(); b.updatedAt = now;
        rules.save(b);
      }
    }
    rules.flush();
    List<EscalationRule> after = list();
    audit.record(new AuditService.Entry("escalation.rules_updated").actor(u).data("before", beforeShape, "after", after.stream().map(EscalationService::strip).toList()));
    return after;
  }
}
