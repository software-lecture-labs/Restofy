package com.restofy.kitchen.infrastructure.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.TransactionException;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

/** Limits only signed Order events, with a budget separate from staff traffic. */
final class OrderEventRateLimitFilter extends OncePerRequestFilter {

	static final String STATE_HEADER = "X-Restofy-Rate-Limit";
	static final String UNAVAILABLE = "unavailable";
	private static final KitchenRateLimitProperties.Operation OPERATION =
			KitchenRateLimitProperties.Operation.ORDER_EVENT;

	private final KitchenRateLimitProperties properties;
	private final KitchenRateLimitStore store;

	OrderEventRateLimitFilter(KitchenRateLimitProperties properties, KitchenRateLimitStore store) {
		this.properties = properties;
		this.store = store;
	}

	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
			throws ServletException, IOException {
		Object verified = request.getAttribute(VerifiedOrderRequest.ATTRIBUTE);
		var authentication = SecurityContextHolder.getContext().getAuthentication();
		if (!(verified instanceof VerifiedOrderRequest order)
				|| authentication == null || !authentication.isAuthenticated()
				|| !OrderCallerVerifier.SUBJECT.equals(authentication.getPrincipal())
				|| authentication.getAuthorities().stream().noneMatch(authority ->
						OrderEventSecurityConfiguration.AUTHORITY.equals(authority.getAuthority()))) {
			response.setStatus(HttpServletResponse.SC_FORBIDDEN);
			return;
		}
		String bucket = KitchenRateLimitFilter.digest(OrderCallerVerifier.SUBJECT + ":" + order.restaurantId());
		long retryAfter;
		try {
			retryAfter = store.hit(order.restaurantId(), OPERATION.name(), bucket,
					properties.limits().get(OPERATION), properties.windowSeconds(), properties.maxBucketsPerRestaurant());
		} catch (DataAccessException | TransactionException _) {
			response.setHeader(STATE_HEADER, UNAVAILABLE);
			KitchenRateLimitFilter.problem(response, HttpStatus.SERVICE_UNAVAILABLE, "RATE_LIMIT_UNAVAILABLE",
					"Request rate limits are currently unavailable", 2);
			return;
		}
		if (retryAfter > 0) {
			KitchenRateLimitFilter.problem(response, HttpStatus.TOO_MANY_REQUESTS, "RATE_LIMITED",
					"Too many requests. Retry later.", retryAfter);
			return;
		}
		chain.doFilter(request, response);
	}
}
