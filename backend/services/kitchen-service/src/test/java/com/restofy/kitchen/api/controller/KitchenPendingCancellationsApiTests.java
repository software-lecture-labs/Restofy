package com.restofy.kitchen.api.controller;

import com.restofy.kitchen.application.contract.OrderCancellationRequestedMessage;
import com.restofy.kitchen.application.service.AcceptedOrderIngestService;
import com.restofy.kitchen.application.service.OrderCancellationConfirmationService;
import com.restofy.kitchen.domain.enums.OrderDecision;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static com.restofy.kitchen.support.KitchenTestAuth.kitchen;
import static com.restofy.kitchen.support.OrderMessages.simple;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The pending list uses the real Kitchen tables and never exposes another restaurant's requests. */
@SpringBootTest
@AutoConfigureMockMvc
class KitchenPendingCancellationsApiTests {

	@Autowired MockMvc mvc;
	@Autowired AcceptedOrderIngestService ingest;
	@Autowired OrderCancellationConfirmationService confirmations;
	@Autowired JdbcTemplate jdbc;

	private UUID ask(UUID restaurant, String scope) {
		UUID order = UUID.randomUUID();
		ingest.ingest(simple(restaurant, order));
		UUID line = jdbc.queryForObject("SELECT i.order_item_id FROM kitchen_order_items i "
				+ "JOIN kitchen_orders o ON o.id=i.kitchen_order_id WHERE o.restaurant_id=? AND o.order_id=?", UUID.class,
				restaurant, order);
		UUID cancellation = UUID.randomUUID();
		confirmations.register(new OrderCancellationRequestedMessage(UUID.randomUUID(),
				OrderCancellationRequestedMessage.TYPE, 1, Instant.now(), restaurant, order, cancellation, scope, true,
				List.of(new OrderCancellationRequestedMessage.Item(line, 1))));
		return cancellation;
	}

	@Test
	void pendingIsTenantScopedPagedAndAnswerRemovesIt() throws Exception {
		UUID restaurant = UUID.randomUUID();
		UUID foreign = UUID.randomUUID();
		UUID first = ask(restaurant, "FULL");
		UUID second = ask(restaurant, "PARTIAL");
		ask(foreign, "FULL");
		String path = "/api/v1/kitchen/order-cancellations/pending";
		mvc.perform(get(path + "?scope=FULL&page=0&size=1").with(kitchen(restaurant)))
				.andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(1))
				.andExpect(jsonPath("$.content[0].cancellationId").value(first.toString()))
				.andExpect(jsonPath("$.content[0].orderNumber").isNotEmpty())
				.andExpect(jsonPath("$.content[0].tableNumber").isNotEmpty());
		mvc.perform(get(path).with(kitchen(restaurant))).andExpect(jsonPath("$.totalElements").value(2));
		mvc.perform(get(path + "?scope=UNKNOWN").with(kitchen(restaurant))).andExpect(status().isBadRequest());
		UUID order = jdbc.queryForObject("SELECT order_id FROM order_cancellation_confirmations WHERE cancellation_id=?",
				UUID.class, second);
		confirmations.answer(restaurant, UUID.randomUUID(), UUID.randomUUID(), order, second, OrderDecision.REJECTED);
		mvc.perform(get(path).with(kitchen(restaurant))).andExpect(jsonPath("$.totalElements").value(1));
	}
}
