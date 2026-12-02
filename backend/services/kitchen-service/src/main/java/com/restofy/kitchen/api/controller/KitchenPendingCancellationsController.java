package com.restofy.kitchen.api.controller;

import com.restofy.kitchen.api.dto.response.PageResponse;
import com.restofy.kitchen.api.dto.response.PendingOrderCancellationResponse;
import com.restofy.kitchen.api.support.QueryParams;
import com.restofy.kitchen.application.service.OrderCancellationConfirmationService;
import com.restofy.kitchen.infrastructure.security.KitchenPrincipal;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Only requests that still need a kitchen answer. The Order service's final decision is a separate later event. */
@RestController
@RequestMapping("/api/v1/kitchen/order-cancellations/pending")
public class KitchenPendingCancellationsController {

	private final OrderCancellationConfirmationService confirmations;

	public KitchenPendingCancellationsController(OrderCancellationConfirmationService confirmations) {
		this.confirmations = confirmations;
	}

	@GetMapping
	public PageResponse<PendingOrderCancellationResponse> list(@AuthenticationPrincipal KitchenPrincipal principal,
			@RequestParam(required = false) String scope, @RequestParam(required = false) String page,
			@RequestParam(required = false) String size) {
		if (scope != null && !"FULL".equals(scope) && !"PARTIAL".equals(scope)) {
			throw QueryParams.badRequest("scope must be FULL or PARTIAL");
		}
		return PageResponse.from(confirmations.pending(principal.restaurantId(), scope,
				QueryParams.parseInt("page", page, 0, 0, Integer.MAX_VALUE),
				QueryParams.parseInt("size", size, QueryParams.DEFAULT_SIZE, 1, QueryParams.MAX_SIZE)));
	}
}
