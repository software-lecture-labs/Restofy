package com.restofy.kitchen.api.dto.response;

import com.restofy.kitchen.application.contract.OrderCancellationRequestedMessage;
import com.restofy.kitchen.domain.enums.ConfirmationStatus;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** An unanswered Order request and the Kitchen order snapshot needed to find it without opening every order. */
public record PendingOrderCancellationResponse(UUID cancellationId, UUID orderId, String orderNumber,
		String tableNumber, String scope, List<OrderCancellationRequestedMessage.Item> items, Instant requestedAt,
		ConfirmationStatus status) {
}
