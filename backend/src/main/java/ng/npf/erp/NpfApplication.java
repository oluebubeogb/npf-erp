package ng.npf.erp;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.scheduling.annotation.EnableScheduling;

/**
 * One image, two roles: NPF_ROLE=api (REST + WebSocket + seed) or NPF_ROLE=worker (escalation scheduler).
 */
@SpringBootApplication
@EnableScheduling
@EnableJpaRepositories(considerNestedRepositories = true)
public class NpfApplication {
  public static void main(String[] args) {
    SpringApplication.run(NpfApplication.class, args);
  }
}
