package com.restofy.kitchen.application.contract;

import java.time.Instant;
import java.util.UUID;

/**
 * Kitchen's versioned "order is ready in the kitchen" outbox event (schemaVersion 1). With the {@code kitchen-order}
 * profile {@code HttpOrderEventSink} sends it to the Order service's {@code kitchen} endpoint as
 * {@code kitchenStatus READY}, only after the order's PREPARING was delivered; its Notification delivery has no sender
 * yet. Minimal on purpose: no user, table, product, note or price data.
 */
public record KitchenOrderReadyMessage(
		UUID eventId,
		String eventType,
		int schemaVersion,
		Instant occurredAt,
		UUID restaurantId,
		UUID orderId,
		long aggregateVersion,
		String correlationId,
		UUID causationId,
		Payload payload) implements OutboundMessage {

	public static final String TYPE = "KitchenOrderReady";
	public static final int SCHEMA_VERSION = 1;

	public record Payload(String preparationStatus, Instant startedAt, Instant readyAt) {
	}
}
