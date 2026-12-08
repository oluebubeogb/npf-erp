package ng.npf.erp.web;

import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import ng.npf.erp.infra.KafkaPublisher;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.Map;

import static ng.npf.erp.service.Notifier.map;

@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@RestController
public class HealthController {
  private final JdbcTemplate jdbc; private final KafkaPublisher kafka;
  public HealthController(JdbcTemplate jdbc, KafkaPublisher kafka) { this.jdbc = jdbc; this.kafka = kafka; }

  @GetMapping("/health")
  public ResponseEntity<Map<String, Object>> health() {
    try { jdbc.queryForObject("SELECT 1", Integer.class); }
    catch (Exception e) { return ResponseEntity.status(503).body(map("status", "down", "db", "down")); }
    return ResponseEntity.ok(map("status", "ok", "db", "up", "kafka", kafka.status(), "time", Instant.now().toString()));
  }
}
