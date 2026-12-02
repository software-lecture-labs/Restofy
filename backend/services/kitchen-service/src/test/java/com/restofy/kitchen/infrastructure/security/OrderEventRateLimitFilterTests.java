package com.restofy.kitchen.infrastructure.security;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.EnumMap;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class OrderEventRateLimitFilterTests {

	private final KitchenRateLimitStore store = mock(KitchenRateLimitStore.class);
	private final OrderEventRateLimitFilter filter = new OrderEventRateLimitFilter(properties(), store);
	private final UUID restaurant = UUID.randomUUID();

	@AfterEach
	void clearIdentity() {
		SecurityContextHolder.clearContext();
	}

	@Test
	void verifiedOrderIdentityUsesItsOwnBucketAndReturns429WithRetryAfter() throws Exception {
		authenticate();
		when(store.hit(eq(restaurant), eq("ORDER_EVENT"), anyString(), eq(2), eq(60), eq(100)))
				.thenReturn(23L);
		var response = new MockHttpServletResponse();
		var chain = new MockFilterChain();
		filter.doFilter(request(true), response, chain);

		assertEquals(429, response.getStatus());
		assertEquals("23", response.getHeader("Retry-After"));
		assertNull(chain.getRequest());
	}

	@Test
	void unavailableSharedCounterFailsClosedWithAnExplicitRetrySignal() throws Exception {
		authenticate();
		when(store.hit(eq(restaurant), eq("ORDER_EVENT"), anyString(), eq(2), eq(60), eq(100)))
				.thenThrow(new DataAccessResourceFailureException("unavailable"));
		var response = new MockHttpServletResponse();
		var chain = new MockFilterChain();
		filter.doFilter(request(true), response, chain);

		assertEquals(503, response.getStatus());
		assertEquals("2", response.getHeader("Retry-After"));
		assertEquals("unavailable", response.getHeader(OrderEventRateLimitFilter.STATE_HEADER));
		assertNull(chain.getRequest());
	}

	@Test
	void anUnverifiedRequestCannotSpendTheServiceQuota() throws Exception {
		authenticate();
		var response = new MockHttpServletResponse();
		var chain = new MockFilterChain();
		filter.doFilter(request(false), response, chain);
		assertEquals(403, response.getStatus());
		assertNull(chain.getRequest());
		verifyNoInteractions(store);
	}

	@Test
	void anAdmittedRequestContinuesToTheExistingReceiver() throws Exception {
		authenticate();
		var chain = new MockFilterChain();
		filter.doFilter(request(true), new MockHttpServletResponse(), chain);
		assertNotNull(chain.getRequest());
	}

	private MockHttpServletRequest request(boolean verified) {
		var request = new MockHttpServletRequest("POST", OrderEventSecurityConfiguration.PATH);
		if (verified) {
			request.setAttribute(VerifiedOrderRequest.ATTRIBUTE, new VerifiedOrderRequest(restaurant, new byte[]{1}));
		}
		return request;
	}

	private void authenticate() {
		SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(
				OrderCallerVerifier.SUBJECT, null,
				List.of(new SimpleGrantedAuthority(OrderEventSecurityConfiguration.AUTHORITY))));
	}

	private static KitchenRateLimitProperties properties() {
		var limits = new EnumMap<KitchenRateLimitProperties.Operation, Integer>(KitchenRateLimitProperties.Operation.class);
		for (var operation : KitchenRateLimitProperties.Operation.values()) {
			limits.put(operation, 2);
		}
		return new KitchenRateLimitProperties(60, 100, limits);
	}
}
