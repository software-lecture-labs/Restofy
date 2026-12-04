package com.restofy.order.infrastructure.security;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpMethod;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;

/**
 * Order endpoints that accept a signed Waiter service call with a delegated staff session.
 */
enum WaiterRoute {
    SERVE(HttpMethod.POST, "/api/v1/internal/orders/{orderId}/serve"),
    STATUS(HttpMethod.GET, "/api/v1/internal/orders/{orderId}/serve-commands/{commandId}"),
    SEARCH(HttpMethod.POST, "/api/v1/orders/search"),
    SUMMARIES(HttpMethod.POST, "/api/v1/orders/session-summaries");

    private final String path;
    private final PathPatternRequestMatcher matcher;

    WaiterRoute(HttpMethod method, String path) {
        this.path = path;
        this.matcher = PathPatternRequestMatcher.withDefaults().matcher(method, path);
    }

    String path() {
        return path;
    }

    boolean matches(HttpServletRequest request) {
        return matcher.matches(request);
    }
}
