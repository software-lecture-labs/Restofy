package com.restofy.kitchen.infrastructure.security;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.core.context.SecurityContextHolder;
import tools.jackson.databind.json.JsonMapper;

import java.util.EnumMap;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class KitchenRateLimitFilterTests {

	private final KitchenRateLimitStore store = mock(KitchenRateLimitStore.class);
	private final KitchenRateLimitFilter filter = new KitchenRateLimitFilter(properties(), store);
	private final UUID restaurant = UUID.randomUUID();
	private final UUID user = UUID.randomUUID();

	@AfterEach
	void clearIdentity() {
		SecurityContextHolder.clearContext();
	}

	@ParameterizedTest
	@CsvSource({
			"GET,/api/v1/kitchen/orders,ORDER_LIST",
			"HEAD,/api/v1/kitchen/orders,ORDER_LIST",
			"GET,/api/v1/kitchen/orders/00000000-0000-0000-0000-000000000001,ORDER_DETAIL",
			"GET,/api/v1/kitchen/orders/00000000-0000-0000-0000-000000000001/cancellation-requests,HISTORY_READ",
			"GET,/api/v1/kitchen/orders/00000000-0000-0000-0000-000000000001/order-cancellations,HISTORY_READ",
			"PATCH,/api/v1/kitchen/orders/00000000-0000-0000-0000-000000000001/start-preparation,PREPARATION",
			"PATCH,/api/v1/kitchen/orders/00000000-0000-0000-0000-000000000001/mark-ready,PREPARATION",
			"POST,/api/v1/kitchen/orders/00000000-0000-0000-0000-000000000001/cancellation-requests,CANCELLATION",
			"POST,/api/v1/kitchen/orders/00000000-0000-0000-0000-000000000001/order-cancellations/00000000-0000-0000-0000-000000000002/answer,CANCELLATION",
			"PATCH,/api/v1/kitchen/products/00000000-0000-0000-0000-000000000001/availability,PRODUCT_CHANGE",
			"GET,/api/v1/kitchen/products/closed,PRODUCT_READ",
			"GET,/api/v1/kitchen/products,PRODUCT_READ",
			"GET,/api/v1/kitchen/order-cancellations/pending,HISTORY_READ",
			"GET,/api/v1/kitchen/products/00000000-0000-0000-0000-000000000001/availability,PRODUCT_READ"
	})
	void allTargetRoutesReturn429WithTheStoreRetryTime(String method, String path, String operation) throws Exception {
		authenticate();
		when(store.hit(eq(restaurant), eq(operation), anyString(), eq(2), eq(60), eq(100))).thenReturn(37L);
		var chain = new MockFilterChain();
		var response = new MockHttpServletResponse();
		filter.doFilter(new MockHttpServletRequest(method, path), response, chain);

		assertEquals(429, response.getStatus());
		assertEquals("37", response.getHeader("Retry-After"));
		assertEquals("application/problem+json", response.getContentType());
		assertEquals("RATE_LIMITED", JsonMapper.shared().readTree(response.getContentAsString()).get("code").asText());
		assertNull(chain.getRequest());
		verify(store).hit(eq(restaurant), eq(operation), anyString(), eq(2), eq(60), eq(100));
	}

	@Test
	void admittedRequestsProceedAndInternalEventRouteIsNeverTakenForStaff() throws Exception {
		authenticate();
		var chain = new MockFilterChain();
		var response = new MockHttpServletResponse();
		filter.doFilter(new MockHttpServletRequest("GET", "/api/v1/kitchen/orders"), response, chain);
		assertNotNull(chain.getRequest());
		assertNull(response.getHeader("Retry-After"));

		filter.doFilter(new MockHttpServletRequest("POST", OrderEventSecurityConfiguration.PATH),
				new MockHttpServletResponse(), new MockFilterChain());
		verify(store).hit(eq(restaurant), eq("ORDER_LIST"), anyString(), eq(2), eq(60), eq(100));
	}

	@Test
	void requestsWithoutVerifiedStaffIdentityDoNotSpendAQuota() throws Exception {
		var chain = new MockFilterChain();
		var response = new MockHttpServletResponse();
		filter.doFilter(new MockHttpServletRequest("GET", "/api/v1/kitchen/orders"), response, chain);
		assertEquals(403, response.getStatus());
		assertNull(chain.getRequest());
		verifyNoInteractions(store);
	}

	@Test
	void aDifferentAuthenticationTypeCannotBypassTheLimiterWithAForgedRole() throws Exception {
		SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(
				new KitchenPrincipal(user, restaurant), null, AuthorityUtils.createAuthorityList("ROLE_KITCHEN")));
		var response = new MockHttpServletResponse();
		var chain = new MockFilterChain();
		filter.doFilter(new MockHttpServletRequest("GET", "/api/v1/kitchen/orders"), response, chain);
		assertEquals(403, response.getStatus());
		assertNull(chain.getRequest());
		verifyNoInteractions(store);
	}

	@Test
	void unavailableCounterFailsClosed() throws Exception {
		authenticate();
		when(store.hit(eq(restaurant), eq("ORDER_LIST"), anyString(), eq(2), eq(60), eq(100)))
				.thenThrow(new DataAccessResourceFailureException("test outage"));
		var response = new MockHttpServletResponse();
		var chain = new MockFilterChain();
		filter.doFilter(new MockHttpServletRequest("GET", "/api/v1/kitchen/orders"), response, chain);
		assertEquals(503, response.getStatus());
		assertEquals("2", response.getHeader("Retry-After"));
		assertEquals("RATE_LIMIT_UNAVAILABLE",
				JsonMapper.shared().readTree(response.getContentAsString()).get("code").asText());
		assertNull(chain.getRequest());
	}

	private void authenticate() {
		SecurityContextHolder.getContext().setAuthentication(
				new KitchenAuthentication(new KitchenPrincipal(user, restaurant), StaffRole.KITCHEN));
	}

	private static KitchenRateLimitProperties properties() {
		var limits = new EnumMap<KitchenRateLimitProperties.Operation, Integer>(KitchenRateLimitProperties.Operation.class);
		for (var operation : KitchenRateLimitProperties.Operation.values()) {
			limits.put(operation, 2);
		}
		return new KitchenRateLimitProperties(60, 100, limits);
	}
}
