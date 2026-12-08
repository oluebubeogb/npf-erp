package ng.npf.erp.infra;

import ng.npf.erp.service.EscalationWorker;
import ng.npf.erp.service.SeedRunner;
import org.springframework.boot.LazyInitializationExcludeFilter;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.WebSocketHandler;

/**
 * Used with SPRING_MAIN_LAZY_INITIALIZATION=true (the worker's default). Beans that must start by themselves
 * (scheduled jobs, start-up runners, the WebSocket handler) stay eager; everything else is created on first use.
 */
@Configuration
public class LazyConfig {
  @Bean static LazyInitializationExcludeFilter eagerCore() {
    return LazyInitializationExcludeFilter.forBeanTypes(EscalationWorker.class, KafkaPublisher.class, SeedRunner.class, WebSocketHandler.class);
  }
}
