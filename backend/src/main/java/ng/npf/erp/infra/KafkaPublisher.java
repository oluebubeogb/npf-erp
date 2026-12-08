package ng.npf.erp.infra;

import ng.npf.erp.common.Crypto;
import ng.npf.erp.common.Env;
import org.apache.kafka.clients.admin.AdminClient;
import org.apache.kafka.clients.admin.AdminClientConfig;
import org.apache.kafka.clients.admin.NewTopic;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.autoconfigure.kafka.KafkaProperties;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.*;
import java.util.concurrent.TimeUnit;

/**
 * Publishes platform events to Kafka. Degrades gracefully: when KAFKA_ENABLED=false or the broker is
 * unreachable, events are skipped (logged) and requests continue. The database is the system of record.
 */
@Component
public class KafkaPublisher {
  public static final String ALERTS = "npf.alerts", ESCALATIONS = "npf.escalations", AUDIT = "npf.audit";
  private static final Logger log = LoggerFactory.getLogger("Kafka");
  private final Env env;
  private final ObjectProvider<KafkaTemplate<String, String>> template;
  private final KafkaProperties props;
  private volatile boolean connected = false;

  public KafkaPublisher(Env env, ObjectProvider<KafkaTemplate<String, String>> template, KafkaProperties props) {
    this.env = env; this.template = template; this.props = props;
    if (!env.kafkaEnabled) log.info("KAFKA_ENABLED=false - event streaming disabled");
  }

  public String status() { return env.kafkaEnabled ? (connected ? "connected" : "unavailable") : "disabled"; }

  /** Checks the broker (and creates topics) at start-up and every 30 s. */
  @Scheduled(initialDelay = 1000, fixedDelayString = "#{${KAFKA_PROBE_SECONDS:30} * 1000}")
  public void probe() {
    if (!env.kafkaEnabled) return;
    Map<String, Object> cfg = new HashMap<>();
    cfg.put(AdminClientConfig.BOOTSTRAP_SERVERS_CONFIG, String.join(",", props.getBootstrapServers()));
    cfg.put(AdminClientConfig.REQUEST_TIMEOUT_MS_CONFIG, 3000);
    cfg.put(AdminClientConfig.DEFAULT_API_TIMEOUT_MS_CONFIG, 4000);
    try (AdminClient admin = AdminClient.create(cfg)) {
      Set<String> existing = admin.listTopics().names().get(4, TimeUnit.SECONDS);
      List<NewTopic> missing = new ArrayList<>();
      for (String t : List.of(ALERTS, ESCALATIONS, AUDIT)) if (!existing.contains(t)) missing.add(new NewTopic(t, 3, (short) 1));
      if (!missing.isEmpty()) admin.createTopics(missing).all().get(5, TimeUnit.SECONDS);
      if (!connected) log.info("Connected to {}", props.getBootstrapServers());
      connected = true;
    } catch (Exception e) {
      if (connected || log.isDebugEnabled()) log.warn("Kafka unavailable ({}); continuing without streaming", e.getClass().getSimpleName());
      else log.warn("Kafka unavailable; continuing without streaming, retry in 30s");
      connected = false;
    }
  }

  public void publish(String topic, String key, Object value) {
    if (!env.kafkaEnabled || !connected) return;
    KafkaTemplate<String, String> t = template.getIfAvailable();
    if (t == null) return;
    try {
      t.send(topic, key, Crypto.json(value)).whenComplete((r, ex) -> { if (ex != null) log.warn("Publish to {} failed: {}", topic, ex.getMessage()); });
    } catch (Exception e) {
      log.warn("Publish to {} failed: {}", topic, e.getMessage());
    }
  }
}
