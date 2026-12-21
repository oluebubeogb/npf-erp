package ng.npf.erp.security;

import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import jakarta.servlet.http.HttpServletResponse;
import ng.npf.erp.common.Env;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.argon2.Argon2PasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.List;

@Configuration
public class SecurityConfig {

  /** Argon2id (Bouncy Castle): 19 MiB memory, 2 iterations, 1 lane (OWASP minimum profile). */
  @Bean PasswordEncoder passwordEncoder() { return new Argon2PasswordEncoder(16, 32, 1, 19456, 2); }

  @Bean @ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
  SecurityFilterChain chain(HttpSecurity http, AuthFilter auth, RateLimitFilter rate, Env env) throws Exception {
    http.csrf(c -> c.disable()) // bearer tokens; refresh cookie is SameSite=Strict
        .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .cors(c -> c.configurationSource(cors(env)))
        .headers(h -> h
            .contentSecurityPolicy(csp -> csp.policyDirectives("default-src 'none'; frame-ancestors 'none'"))
            .frameOptions(f -> f.deny())
            .referrerPolicy(r -> r.policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.NO_REFERRER))
            .httpStrictTransportSecurity(hs -> hs.includeSubDomains(true).maxAgeInSeconds(31536000)))
        .authorizeHttpRequests(a -> a
            .requestMatchers("/auth/login", "/auth/totp/**", "/auth/refresh", "/health", "/actuator/health/**", "/ws", "/error", "/integrations/v1/incidents").permitAll()
            .anyRequest().authenticated())
        .exceptionHandling(e -> e.authenticationEntryPoint((req, res, ex) -> {
          res.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
          res.setContentType("application/json");
          res.getWriter().write("{\"statusCode\":401,\"message\":\"Not signed in\",\"error\":\"Unauthorized\"}");
        }))
        .addFilterBefore(rate, UsernamePasswordAuthenticationFilter.class)
        .addFilterAfter(auth, RateLimitFilter.class);
    return http.build();
  }

  UrlBasedCorsConfigurationSource cors(Env env) {
    CorsConfiguration c = new CorsConfiguration();
    c.setAllowedOrigins(env.corsOrigins);
    c.setAllowCredentials(true);
    c.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
    c.setAllowedHeaders(List.of("Content-Type", "Authorization", "X-Device-Id", "X-Client"));
    UrlBasedCorsConfigurationSource src = new UrlBasedCorsConfigurationSource();
    src.registerCorsConfiguration("/**", c);
    return src;
  }

  // the filters are added to the security chain only, not as plain servlet filters
  @Bean @ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET) FilterRegistrationBean<AuthFilter> noAutoAuth(AuthFilter f) { var r = new FilterRegistrationBean<>(f); r.setEnabled(false); return r; }
  @Bean @ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET) FilterRegistrationBean<RateLimitFilter> noAutoRate(RateLimitFilter f) { var r = new FilterRegistrationBean<>(f); r.setEnabled(false); return r; }
}
