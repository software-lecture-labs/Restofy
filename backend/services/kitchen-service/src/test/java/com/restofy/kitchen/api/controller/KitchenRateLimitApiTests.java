package com.restofy.kitchen.api.controller;

import com.restofy.kitchen.support.StaffTokens;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.util.UUID;

import static com.restofy.kitchen.support.KitchenTestAuth.csrf;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Real cookie/security chain and PostgreSQL counters. Tests are prepared here but intentionally not run. */
@TestPropertySource(properties = {
		"restofy.kitchen.rate-limit.limits.order-list=1",
		"restofy.kitchen.rate-limit.limits.order-detail=1",
		"restofy.kitchen.rate-limit.limits.history-read=1",
		"restofy.kitchen.rate-limit.limits.preparation=1",
		"restofy.kitchen.rate-limit.limits.cancellation=1",
		"restofy.kitchen.rate-limit.limits.product-change=1",
		"restofy.kitchen.rate-limit.limits.product-read=1"
})
class KitchenRateLimitApiTests extends StaffCookieTestBase {

	private static final String ORDERS = "/api/v1/kitchen/orders";

	@ParameterizedTest
	@CsvSource({
			"GET,/api/v1/kitchen/orders",
			"GET,/api/v1/kitchen/orders/00000000-0000-0000-0000-000000000001",
			"GET,/api/v1/kitchen/orders/00000000-0000-0000-0000-000000000001/cancellation-requests",
			"GET,/api/v1/kitchen/orders/00000000-0000-0000-0000-000000000001/order-cancellations",
			"GET,/api/v1/kitchen/order-cancellations/pending",
			"PATCH,/api/v1/kitchen/orders/00000000-0000-0000-0000-000000000001/start-preparation",
			"PATCH,/api/v1/kitchen/orders/00000000-0000-0000-0000-000000000001/mark-ready",
			"POST,/api/v1/kitchen/orders/00000000-0000-0000-0000-000000000001/cancellation-requests",
			"POST,/api/v1/kitchen/orders/00000000-0000-0000-0000-000000000001/order-cancellations/00000000-0000-0000-0000-000000000002/answer",
			"PATCH,/api/v1/kitchen/products/00000000-0000-0000-0000-000000000001/availability",
			"GET,/api/v1/kitchen/products/closed",
			"GET,/api/v1/kitchen/products",
			"GET,/api/v1/kitchen/products/00000000-0000-0000-0000-000000000001/availability"
	})
	void everyTargetRouteUsesTheRealSecurityAndRateLimitChains(String method, String path) throws Exception {
		UUID tenant = UUID.randomUUID();
		String cook = StaffTokens.access("KITCHEN", tenant, UUID.randomUUID());
		try {
			mvc.perform(withCookie(request(method, path), cook).with(csrf()))
					.andExpect(result -> assertNotEquals(429, result.getResponse().getStatus()));
			mvc.perform(withCookie(request(method, path), cook).with(csrf()))
					.andExpect(status().isTooManyRequests()).andExpect(header().exists("Retry-After"));
		} finally {
			jdbc.update("DELETE FROM kitchen_rate_limits WHERE restaurant_id = ?", tenant);
		}
	}

	@Test
	void readLimitIsPerVerifiedUserAndTenantAndReopensAfterExpiry() throws Exception {
		UUID tenant = UUID.randomUUID();
		UUID other = UUID.randomUUID();
		UUID user = UUID.randomUUID();
		String cook = StaffTokens.access("KITCHEN", tenant, user);
		String colleague = StaffTokens.access("KITCHEN", tenant, UUID.randomUUID());
		String otherTenant = StaffTokens.access("KITCHEN", other, user);
		try {
			mvc.perform(withCookie(get(ORDERS), cook)).andExpect(status().isOk());
			mvc.perform(withCookie(get(ORDERS).header("X-Restaurant-Id", UUID.randomUUID().toString()), cook))
					.andExpect(status().isTooManyRequests()).andExpect(header().exists("Retry-After"))
					.andExpect(jsonPath("$.code").value("RATE_LIMITED"));
			mvc.perform(withCookie(get(ORDERS), colleague)).andExpect(status().isOk());
			mvc.perform(withCookie(get(ORDERS), otherTenant)).andExpect(status().isOk());
			jdbc.update("UPDATE kitchen_rate_limits SET expires_at = now() - interval '1 second' "
					+ "WHERE restaurant_id = ? AND operation = 'ORDER_LIST'", tenant);
			mvc.perform(withCookie(get(ORDERS), cook)).andExpect(status().isOk());
		} finally {
			jdbc.update("DELETE FROM kitchen_rate_limits WHERE restaurant_id IN (?, ?)", tenant, other);
		}
	}

	@Test
	void blockedRepeatDoesNotChangeStateAndSameCommandStillReplaysAfterWindow() throws Exception {
		UUID tenant = UUID.randomUUID();
		UUID order = accept(tenant);
		String cook = StaffTokens.access("KITCHEN", tenant, UUID.randomUUID());
		String command = UUID.randomUUID().toString();
		String path = ORDERS + "/" + order + "/start-preparation";
		try {
			mvc.perform(withCookie(patch(path).header(KEY, command), cook).with(csrf())).andExpect(status().isOk());
			mvc.perform(withCookie(patch(path).header(KEY, command), cook).with(csrf()))
					.andExpect(status().isTooManyRequests()).andExpect(header().exists("Retry-After"));
			assertEquals("PREPARING", statusOf(tenant, order));
			assertEquals(1, jdbc.queryForObject("""
					SELECT count(*) FROM kitchen_status_history h JOIN kitchen_orders o ON o.id = h.kitchen_order_id
					WHERE o.restaurant_id = ? AND o.order_id = ? AND h.to_status = 'PREPARING'
					""", Integer.class, tenant, order));
			jdbc.update("UPDATE kitchen_rate_limits SET expires_at = now() - interval '1 second' "
					+ "WHERE restaurant_id = ? AND operation = 'PREPARATION'", tenant);
			mvc.perform(withCookie(patch(path).header(KEY, command), cook).with(csrf())).andExpect(status().isOk());
			assertEquals(1, jdbc.queryForObject("""
					SELECT count(*) FROM kitchen_status_history h JOIN kitchen_orders o ON o.id = h.kitchen_order_id
					WHERE o.restaurant_id = ? AND o.order_id = ? AND h.to_status = 'PREPARING'
					""", Integer.class, tenant, order));
		} finally {
			jdbc.update("DELETE FROM kitchen_rate_limits WHERE restaurant_id = ?", tenant);
		}
	}

	@Test
	void anonymousAndWrongRoleRemainDeniedBeforeTheQuota() throws Exception {
		UUID tenant = UUID.randomUUID();
		mvc.perform(get(ORDERS)).andExpect(status().isUnauthorized());
		mvc.perform(withCookie(get(ORDERS), StaffTokens.access("WAITER", tenant, UUID.randomUUID())))
				.andExpect(status().isForbidden());
		assertEquals(0, jdbc.queryForObject(
				"SELECT count(*) FROM kitchen_rate_limits WHERE restaurant_id = ?", Integer.class, tenant));
	}

	private static MockHttpServletRequestBuilder request(String method, String path) {
		return switch (method) {
			case "GET" -> get(path);
			case "PATCH" -> patch(path).header(KEY, UUID.randomUUID().toString());
			case "POST" -> post(path).header(KEY, UUID.randomUUID().toString());
			default -> throw new IllegalArgumentException(method);
		};
	}
}
