package com.restofy.kitchen.infrastructure.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.security.web.util.matcher.OrRequestMatcher;
import org.springframework.security.web.util.matcher.RequestMatcher;
import org.springframework.transaction.TransactionException;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;

/** Counts only authorised staff requests. No client header, URL parameter or IP address supplies the identity. */
final class KitchenRateLimitFilter extends OncePerRequestFilter {

	private static final PathPatternRequestMatcher.Builder PATHS = PathPatternRequestMatcher.withDefaults();
	private static final String ORDERS = "/api/v1/kitchen/orders";
	private static final String PRODUCTS = "/api/v1/kitchen/products";
	private static final List<Route> ROUTES = List.of(
			new Route(KitchenRateLimitProperties.Operation.ORDER_LIST, read(ORDERS)),
			new Route(KitchenRateLimitProperties.Operation.ORDER_DETAIL, read(ORDERS + "/*")),
			new Route(KitchenRateLimitProperties.Operation.HISTORY_READ, new OrRequestMatcher(
					read(ORDERS + "/*/cancellation-requests"), read(ORDERS + "/*/order-cancellations"),
					read("/api/v1/kitchen/order-cancellations/pending"))),
			new Route(KitchenRateLimitProperties.Operation.PREPARATION, new OrRequestMatcher(
					match(HttpMethod.PATCH, ORDERS + "/*/start-preparation"),
					match(HttpMethod.PATCH, ORDERS + "/*/mark-ready"))),
			new Route(KitchenRateLimitProperties.Operation.CANCELLATION, new OrRequestMatcher(
					match(HttpMethod.POST, ORDERS + "/*/cancellation-requests"),
					match(HttpMethod.POST, ORDERS + "/*/order-cancellations/*/answer"))),
			new Route(KitchenRateLimitProperties.Operation.PRODUCT_CHANGE,
					match(HttpMethod.PATCH, PRODUCTS + "/*/availability")),
			new Route(KitchenRateLimitProperties.Operation.PRODUCT_READ, new OrRequestMatcher(
					read(PRODUCTS), read(PRODUCTS + "/closed"), read(PRODUCTS + "/*/availability"))));

	private final KitchenRateLimitProperties properties;
	private final KitchenRateLimitStore store;

	KitchenRateLimitFilter(KitchenRateLimitProperties properties, KitchenRateLimitStore store) {
		this.properties = properties;
		this.store = store;
	}

	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
			throws ServletException, IOException {
		KitchenRateLimitProperties.Operation operation = ROUTES.stream()
				.filter(route -> route.matcher().matches(request)).map(Route::operation).findFirst().orElse(null);
		if (operation == null) {
			chain.doFilter(request, response);
			return;
		}
		Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
		KitchenPrincipal staff = authentication instanceof KitchenAuthentication staffAuthentication
				? staffAuthentication.getPrincipal() : null;
		if (staff == null) {
			response.setStatus(HttpServletResponse.SC_FORBIDDEN);
			return;
		}
		String bucketKey = digest(staff.userId() + ":" + staff.restaurantId());
		long retryAfter;
		try {
			retryAfter = store.hit(staff.restaurantId(), operation.name(), bucketKey,
					properties.limits().get(operation), properties.windowSeconds(), properties.maxBucketsPerRestaurant());
		} catch (DataAccessException | TransactionException _) {
			problem(response, HttpStatus.SERVICE_UNAVAILABLE, "RATE_LIMIT_UNAVAILABLE",
					"Request rate limits are currently unavailable", 2);
			return;
		}
		if (retryAfter > 0) {
			problem(response, HttpStatus.TOO_MANY_REQUESTS, "RATE_LIMITED", "Too many requests. Retry later.", retryAfter);
			return;
		}
		chain.doFilter(request, response);
	}

	static String digest(String identity) {
		try {
			return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
					.digest(identity.getBytes(StandardCharsets.UTF_8)));
		} catch (NoSuchAlgorithmException e) {
			throw new IllegalStateException("SHA-256 is unavailable", e);
		}
	}

	private static RequestMatcher read(String path) {
		return new OrRequestMatcher(match(HttpMethod.GET, path), match(HttpMethod.HEAD, path));
	}

	private static RequestMatcher match(HttpMethod method, String path) {
		return PATHS.matcher(method, path);
	}

	static void problem(HttpServletResponse response, HttpStatus status, String code, String detail,
			long retryAfter) throws IOException {
		response.setStatus(status.value());
		response.setHeader(HttpHeaders.RETRY_AFTER, Long.toString(retryAfter));
		response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
		response.getOutputStream().write(("{\"type\":\"about:blank\",\"title\":\"" + status.getReasonPhrase()
				+ "\",\"status\":" + status.value() + ",\"detail\":\"" + detail
				+ "\",\"code\":\"" + code + "\",\"retryable\":true}")
				.getBytes(StandardCharsets.UTF_8));
	}

	private record Route(KitchenRateLimitProperties.Operation operation, RequestMatcher matcher) { }
}
