package com.restofy.menu.infrastructure.security;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.AuthorizationFilter;

import java.time.Clock;

/**
 * The chain of the Kitchen service routes, and nothing else: {@code /api/v1/internal/menu/kitchen/**}. It is stateless, has
 * no form login, no HTTP basic, no session and no CSRF check (there is no browser identity here: a cookie or an origin is
 * refused), and admits a request only after {@link KitchenCallerFilter} verified a signed Kitchen service credential. It
 * is declared ahead of every other Menu chain (and of any broader internal chain), so it changes none of them. The Gateway
 * does not route this prefix.
 *
 * <p>With {@code MENU_KITCHEN_CALLER_PUBLIC_KEYS} empty (the default) nobody is trusted and every request is 401. Without a
 * restaurant entry for a key ({@code MENU_KITCHEN_CALLER_RESTAURANTS}) that key acts for nothing (403).
 */
@Configuration
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
class KitchenInternalSecurityConfiguration {

    static final String KITCHEN_PATH = "/api/v1/internal/menu/kitchen/**";

    @Bean
    KitchenCallerSettings kitchenCallerSettings(@Value("${restofy.menu.kitchen.caller-public-keys:}") String publicKeys,
            @Value("${restofy.menu.kitchen.caller-restaurants:}") String restaurants) {
        return KitchenCallerSettings.parse(publicKeys, restaurants);
    }

    /**
     * CSRF protection is switched off on purpose (java:S4502, reviewed): CSRF protects a browser's ambient credentials (cookies,
     * HTTP auth), and this chain accepts none. It is stateless, a request with a {@code Cookie} or {@code Origin} header is
     * refused, and every request must carry its own signed, request-bound service credential, which a cross-site page cannot
     * produce. The staff and customer chains keep their own CSRF and Origin proof.
     */
    @SuppressWarnings("java:S4502")
    @Bean
    @Order(-1)
    SecurityFilterChain kitchenInternalChain(HttpSecurity http, KitchenCallerSettings settings,
            KitchenCredentialReplayGuard replayGuard) {
        http.securityMatcher(KITCHEN_PATH)
                .csrf(AbstractHttpConfigurer::disable)
                .formLogin(AbstractHttpConfigurer::disable)
                .httpBasic(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                .requestCache(cache -> cache.disable())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .exceptionHandling(errors -> errors
                        .authenticationEntryPoint((request, response, e) -> KitchenCallerFilter.reject(response,
                                HttpStatus.UNAUTHORIZED, KitchenCallerFilter.REFUSED))
                        .accessDeniedHandler((request, response, e) -> KitchenCallerFilter.reject(response,
                                HttpStatus.FORBIDDEN, KitchenCallerFilter.REFUSED)))
                .addFilterBefore(new KitchenCallerFilter(settings, replayGuard, Clock.systemUTC()), AuthorizationFilter.class)
                .authorizeHttpRequests(requests -> requests
                        .requestMatchers(HttpMethod.POST, KitchenCallerFilter.COMMAND_PATH)
                        .hasAuthority(KitchenCallerFilter.COMMAND_AUTHORITY)
                        .requestMatchers(HttpMethod.GET, KitchenCallerFilter.CLOSED_PRODUCTS_PATH)
                        .hasAuthority(KitchenCallerFilter.CLOSED_PRODUCTS_AUTHORITY)
                        .requestMatchers(HttpMethod.GET, KitchenCallerFilter.PRODUCT_AVAILABILITY_PATH)
                        .hasAuthority(KitchenCallerFilter.PRODUCT_AVAILABILITY_AUTHORITY)
                        .requestMatchers(HttpMethod.GET, KitchenCallerFilter.CATALOG_PATH)
                        .hasAuthority(KitchenCallerFilter.CATALOG_AUTHORITY)
                        .anyRequest().denyAll());
        return http.build();
    }
}
