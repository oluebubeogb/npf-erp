package ng.npf.erp.infra;

import ng.npf.erp.common.Env;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.listener.ChannelTopic;
import org.springframework.data.redis.listener.RedisMessageListenerContainer;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;

@Configuration
@EnableWebSocket
@ConditionalOnProperty(name = "NPF_ROLE", havingValue = "api", matchIfMissing = true)
public class RealtimeConfig implements WebSocketConfigurer {
  private final RealtimeHandler handler; private final Env env;
  public RealtimeConfig(RealtimeHandler handler, Env env) { this.handler = handler; this.env = env; }

  @Override public void registerWebSocketHandlers(WebSocketHandlerRegistry r) {
    // Browser connections must come from an allowed origin; native mobile clients send no Origin header.
    r.addHandler(handler, "/ws").setAllowedOrigins(env.corsOrigins.toArray(String[]::new));
  }

  @Bean RedisMessageListenerContainer busListener(RedisConnectionFactory cf) {
    RedisMessageListenerContainer c = new RedisMessageListenerContainer();
    c.setConnectionFactory(cf);
    c.addMessageListener(handler, new ChannelTopic(EventsBus.CHANNEL));
    return c;
  }
}
