package ng.npf.erp.service;

import ng.npf.erp.common.Crypto;
import ng.npf.erp.domain.Domain.*;
import ng.npf.erp.infra.EventsBus;
import ng.npf.erp.infra.KafkaPublisher;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.*;

import static ng.npf.erp.service.Notifier.map;

/**
 * Escalation worker (NPF_ROLE=worker). Polls routed, unacknowledged incidents every
 * ESCALATION_POLL_SECONDS. When the next level's rule (stored in the DB) is due, it escalates with a
 * conditional update (safe with several worker replicas), notifies the target level, appends an
 * ESCALATED event, audits it and streams it to Kafka. Timers survive restarts because they are
 * derived from routed_at, not held in memory.
 */
@Component
@ConditionalOnProperty(name = "NPF_ROLE", havingValue = "worker")
public class EscalationWorker {
  private static final Logger log = LoggerFactory.getLogger("EscalationWorker");
  static final Map<String, List<String>> TARGET_TYPES = Map.of(
      "STATION", List.of("DIVISION", "POST", "SPECIAL_FORMATION"), "AREA_COMMAND", List.of("AREA_COMMAND"),
      "STATE_COMMAND", List.of("STATE_COMMAND", "FCT_COMMAND"), "ZONE", List.of("ZONE"), "FORCE_HQ", List.of("FORCE_HQ"));
  static final List<String> NOTIFY_ROLES = List.of("SUPER_ADMIN", "ZONE_ADMIN", "COMMAND_ADMIN", "AREA_ADMIN", "DPO", "UNIT_HEAD", "DISPATCHER");

  private final IncidentRepo incidents; private final StationRepo stations; private final OrgNodeRepo nodes; private final RuleRepo rules;
  private final JdbcTemplate jdbc; private final TransactionTemplate tx; private final HierarchyService hierarchy; private final Notifier notifier;
  private final AuditService audit; private final KafkaPublisher kafka; private final EventsBus bus;

  public EscalationWorker(IncidentRepo incidents, StationRepo stations, OrgNodeRepo nodes, RuleRepo rules, JdbcTemplate jdbc, TransactionTemplate tx,
                          HierarchyService hierarchy, Notifier notifier, AuditService audit, KafkaPublisher kafka, EventsBus bus) {
    this.incidents = incidents; this.stations = stations; this.nodes = nodes; this.rules = rules; this.jdbc = jdbc; this.tx = tx;
    this.hierarchy = hierarchy; this.notifier = notifier; this.audit = audit; this.kafka = kafka; this.bus = bus;
    log.info("Escalation worker started");
  }

  @Scheduled(initialDelay = 3000, fixedDelayString = "#{${ESCALATION_POLL_SECONDS:5} * 1000}")
  public void poll() {
    try {
      Instant now = Instant.now();
      for (Incident inc : incidents.findByStatusAndRoutedAtIsNotNull("AWAITING_ACK")) {
        if (inc.ownerStationId == null) continue;
        int level = inc.escalationLevel + 1;
        Optional<EscalationRule> rule = rules.findByPriorityAndLevel(inc.priority, level).filter(r -> r.active);
        if (rule.isEmpty() || now.isBefore(inc.routedAt.plusSeconds(rule.get().afterSeconds))) continue;
        try { escalate(inc, rule.get()); } catch (Exception e) { log.error("escalation of {} failed: {}", inc.ref, e.getMessage()); }
      }
      beat();
    } catch (Exception e) {
      log.warn("poll failed: {}", e.getMessage());
    }
  }

  /** The worker has no web server; the container health check looks at this file's age (touched after every successful poll). */
  private static final java.nio.file.Path HEARTBEAT = java.nio.file.Path.of(System.getenv().getOrDefault("WORKER_HEARTBEAT_FILE", "/tmp/npf-worker-alive"));
  private void beat() {
    try { java.nio.file.Files.writeString(HEARTBEAT, Instant.now().toString()); } catch (Exception e) { log.debug("heartbeat not written: {}", e.getMessage()); }
  }

  void escalate(Incident inc, EscalationRule rule) {
    int level = rule.level;
    Station st = stations.findById(inc.ownerStationId).orElseThrow();
    OrgNode stationNode = nodes.findById(st.orgNodeId).orElseThrow();
    OrgNode target = hierarchy.ancestorOfType(stationNode.path, TARGET_TYPES.get(rule.target)).orElse(stationNode);
    List<UUID> recipients = "STATION".equals(rule.target)
        ? jdbc.queryForList("SELECT u.id FROM app_user u JOIN org_node n ON n.id = u.scope_node_id WHERE u.active AND u.role IN ('DPO','UNIT_HEAD') AND n.path LIKE ?", UUID.class, target.path + "%")
        : jdbc.queryForList("SELECT id FROM app_user WHERE active AND scope_node_id = ? AND role IN ('" + String.join("','", NOTIFY_ROLES) + "')", UUID.class, target.id);
    Boolean won = tx.execute(s -> incidents.escalate(inc.id, level, Instant.now()) == 1);
    if (!Boolean.TRUE.equals(won)) return; // raced with an acknowledgement or another worker
    Map<String, Object> data = map("level", level, "target", rule.target, "targetNodeId", target.id, "targetName", target.name, "afterSeconds", rule.afterSeconds,
        "ruleVersion", rule.version, "recipients", recipients.size());
    notifier.event(inc.id, "ESCALATED", null, data);
    String title = inc.priority + " not acknowledged: " + inc.ref;
    String body = inc.category + " - escalated to " + target.name + " (level " + level + ") after " + rule.afterSeconds + "s.";
    notifier.notify(recipients, "escalation", title, body, map("incidentId", inc.id, "level", level), map("title", title, "body", body, "incidentId", inc.id));
    audit.record(new AuditService.Entry("incident.escalated").target("Incident", inc.id).scope(inc.scopePath).flagged("P1".equals(inc.priority)).dataMap(new LinkedHashMap<>(data)));
    Map<String, Object> k = map("incidentId", inc.id, "ref", inc.ref, "priority", inc.priority);
    k.putAll(data); k.put("at", Instant.now().toString());
    kafka.publish(KafkaPublisher.ESCALATIONS, inc.id.toString(), k);
    bus.toScope("incident.escalated", target.path, map("incidentId", inc.id, "ref", inc.ref, "level", level, "target", target.name));
    bus.toScope("incident.updated", inc.scopePath, map("incidentId", inc.id));
    log.info("Escalated {} to level {} ({}), notified {}", inc.ref, level, target.name, recipients.size());
  }
}
