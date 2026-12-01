package com.restofy.kitchen.api.controller;

import com.restofy.kitchen.application.contract.OrderCancellationRequestedMessage;
import com.restofy.kitchen.application.contract.OrderCancellationRequestedMessage.Item;
import com.restofy.kitchen.application.port.OrderEventSink;
import com.restofy.kitchen.application.service.AcceptedOrderIngestService;
import com.restofy.kitchen.application.service.KitchenPreparationService;
import com.restofy.kitchen.application.service.OrderCancellationConfirmationService;
import com.restofy.kitchen.domain.enums.ConfirmationRequestOutcome;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.ApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static com.restofy.kitchen.support.KitchenTestAuth.csrf;
import static com.restofy.kitchen.support.KitchenTestAuth.kitchen;
import static com.restofy.kitchen.support.OrderMessages.simple;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Without the kitchen-order profile Kitchen sends nothing to the Order service, so no decision on a cancellation can ever
 * come back. The READY guard then does not apply: an open cancellation must not block the order for good. The request or
 * answer stays queued, unchanged, for the day the delivery is switched on.
 */
@SpringBootTest
@AutoConfigureMockMvc
class KitchenReadyWithoutOrderDeliveryTests {

	private static final String KEY = "Idempotency-Key";

	@Autowired
	private MockMvc mvc;
	@Autowired
	private JdbcTemplate jdbc;
	@Autowired
	private AcceptedOrderIngestService ingest;
	@Autowired
	private KitchenPreparationService preparation;
	@Autowired
	private OrderCancellationConfirmationService confirmations;
	@Autowired
	private ApplicationContext context;

	private final UUID restaurant = UUID.randomUUID();
	private final UUID cook = UUID.randomUUID();

	private UUID preparingOrder() {
		UUID orderId = UUID.randomUUID();
		ingest.ingest(simple(restaurant, orderId));
		preparation.startPreparation(restaurant, cook, UUID.randomUUID(), orderId);
		return orderId;
	}

	private void markReady(UUID orderId) throws Exception {
		mvc.perform(patch("/api/v1/kitchen/orders/" + orderId + "/mark-ready").header(KEY, UUID.randomUUID().toString())
						.with(kitchen(restaurant, cook)).with(csrf()))
				.andExpect(status().isOk()).andExpect(jsonPath("$.status").value("READY"));
	}

	/** The queued Kitchen -> Order delivery of the given event type: status and attempts. */
	private String queued(String eventType) {
		return jdbc.queryForObject("""
				SELECT d.status || '/' || d.attempt_count FROM outbox_deliveries d JOIN outbox_events e ON e.id = d.event_id
				WHERE e.restaurant_id = ? AND e.event_type = ? AND d.destination = 'ORDER'
				""", String.class, restaurant, eventType);
	}

	@Test
	void theDeliveryIsOffInThisApplication() {
		assertNull(context.getBeanProvider(OrderEventSink.class).getIfAvailable(), "no OrderEventSink without the kitchen-order profile");
	}

	@Test
	void anOpenKitchenRequestDoesNotBlockReadyAndStaysQueued() throws Exception {
		UUID orderId = preparingOrder();
		mvc.perform(post("/api/v1/kitchen/orders/" + orderId + "/cancellation-requests").header(KEY, UUID.randomUUID().toString())
						.contentType("application/json").content("{\"reasonCode\":\"KITCHEN_ERROR\"}")
						.with(kitchen(restaurant, cook)).with(csrf()))
				.andExpect(status().isAccepted());

		markReady(orderId);

		assertEquals("REQUESTED", jdbc.queryForObject(
				"SELECT status FROM cancellation_requests WHERE restaurant_id = ? AND order_id = ?", String.class, restaurant, orderId));
		assertEquals("PENDING/0", queued("KitchenCancellationRequested"), "the request is still waiting to be sent");
	}

	@Test
	void anAgreedOrderRequestDoesNotBlockReadyAndTheAnswerStaysQueued() throws Exception {
		UUID orderId = preparingOrder();
		UUID line = jdbc.queryForObject("""
				SELECT i.order_item_id FROM kitchen_order_items i JOIN kitchen_orders o ON o.id = i.kitchen_order_id
				WHERE o.restaurant_id = ? AND o.order_id = ? LIMIT 1
				""", UUID.class, restaurant, orderId);
		UUID cancellationId = UUID.randomUUID();
		assertEquals(ConfirmationRequestOutcome.REGISTERED, confirmations.register(new OrderCancellationRequestedMessage(
				UUID.randomUUID(), OrderCancellationRequestedMessage.TYPE, 1, Instant.now(), restaurant, orderId, cancellationId,
				"FULL", true, List.of(new Item(line, 1)))));
		mvc.perform(post("/api/v1/kitchen/orders/" + orderId + "/order-cancellations/" + cancellationId + "/answer")
						.header(KEY, UUID.randomUUID().toString()).contentType("application/json").content("{\"decision\":\"APPROVED\"}")
						.with(kitchen(restaurant, cook)).with(csrf()))
				.andExpect(status().isAccepted());

		markReady(orderId);

		assertEquals("APPROVED:-", jdbc.queryForObject("""
				SELECT status || ':' || coalesce(order_outcome, '-') FROM order_cancellation_confirmations
				WHERE restaurant_id = ? AND cancellation_id = ?
				""", String.class, restaurant, cancellationId));
		assertEquals("PENDING/0", queued("KitchenCancellationDecided"), "the answer is still waiting to be sent");
	}
}
