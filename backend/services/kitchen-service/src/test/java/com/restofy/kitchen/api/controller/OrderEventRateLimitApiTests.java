package com.restofy.kitchen.api.controller;

import com.restofy.kitchen.support.OrderCaller;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import java.util.UUID;

import static com.restofy.kitchen.support.OrderCaller.RESTAURANT;
import static com.restofy.kitchen.support.OrderCaller.SECOND_RESTAURANT;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = "restofy.kitchen.rate-limit.limits.order-event=1")
@AutoConfigureMockMvc
class OrderEventRateLimitApiTests {

	@DynamicPropertySource
	static void openReceiver(DynamicPropertyRegistry registry) {
		OrderCaller.configure(registry);
	}

	@Autowired private MockMvc mvc;
	@Autowired private JdbcTemplate jdbc;

	@Test
	void signedEventsAreLimitedPerTenantAndRetriesRemainIdempotentAfterTheWindow() throws Exception {
		UUID firstOrder = UUID.randomUUID();
		UUID secondOrder = UUID.randomUUID();
		UUID otherOrder = UUID.randomUUID();
		byte[] first = OrderCaller.bytes(OrderCaller.accepted(RESTAURANT, firstOrder,
				UUID.randomUUID(), 0, "first"));
		byte[] second = OrderCaller.bytes(OrderCaller.accepted(RESTAURANT, secondOrder,
				UUID.randomUUID(), 0, "second"));
		byte[] other = OrderCaller.bytes(OrderCaller.accepted(SECOND_RESTAURANT, otherOrder,
				UUID.randomUUID(), 0, "other"));
		jdbc.update("DELETE FROM kitchen_rate_limits WHERE operation = 'ORDER_EVENT' "
				+ "AND restaurant_id IN (?, ?)", RESTAURANT, SECOND_RESTAURANT);
		try {
			send(RESTAURANT, first).andExpect(status().isNoContent());
			send(RESTAURANT, second).andExpect(status().isTooManyRequests())
					.andExpect(header().exists(HttpHeaders.RETRY_AFTER))
					.andExpect(jsonPath("$.code").value("RATE_LIMITED"));
			assertEquals(0, orderCount(secondOrder));
			send(SECOND_RESTAURANT, other).andExpect(status().isNoContent());

			expire(RESTAURANT);
			send(RESTAURANT, second).andExpect(status().isNoContent());
			expire(RESTAURANT);
			send(RESTAURANT, second).andExpect(status().isNoContent());
			assertEquals(1, orderCount(secondOrder));
		} finally {
			jdbc.update("DELETE FROM kitchen_rate_limits WHERE operation = 'ORDER_EVENT' "
					+ "AND restaurant_id IN (?, ?)", RESTAURANT, SECOND_RESTAURANT);
		}
	}

	private ResultActions send(UUID restaurant, byte[] body) throws Exception {
		return mvc.perform(post(OrderCaller.PATH).secure(true).contentType(MediaType.APPLICATION_JSON)
				.content(body).header(HttpHeaders.AUTHORIZATION, OrderCaller.authorization(restaurant, body)));
	}

	private int orderCount(UUID order) {
		return jdbc.queryForObject("SELECT count(*) FROM kitchen_orders WHERE order_id = ?", Integer.class, order);
	}

	private void expire(UUID restaurant) {
		jdbc.update("UPDATE kitchen_rate_limits SET expires_at = statement_timestamp() - interval '1 second' "
				+ "WHERE restaurant_id = ? AND operation = 'ORDER_EVENT'", restaurant);
	}
}
