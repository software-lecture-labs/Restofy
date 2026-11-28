package com.restofy.kitchen.api.dto.response;

import com.restofy.kitchen.application.contract.MenuAvailabilityReceipt;
import com.restofy.kitchen.application.contract.MenuCommandOutcome;
import com.restofy.kitchen.domain.enums.ProductAvailabilityStatus;

import java.util.UUID;

/**
 * What the Menu service CONFIRMED about one availability command: its receipt, for the product of the request.
 * {@code outcome} {@code APPLIED} changed the product, {@code NO_CHANGE} found it already in that status with the same
 * reason. {@code replayed=true} is the stored receipt of an earlier acceptance of the same command: {@code status} and
 * {@code version} are what that execution produced, <b>not necessarily the product's state now</b>. {@code version}
 * is the availability version. Time, actor and publication are not part of Menu's receipt and are not shown; the
 * closed-products list carries Menu's current record. Availability never publishes or archives a product.
 */
public record ProductAvailabilityResponse(
		UUID productId,
		ProductAvailabilityStatus status,
		MenuCommandOutcome outcome,
		boolean replayed,
		long version) {

	/** Only for a complete receipt: the application service lets no other one through. */
	public static ProductAvailabilityResponse from(UUID productId, MenuAvailabilityReceipt receipt) {
		return new ProductAvailabilityResponse(productId, receipt.status(), receipt.outcome(), receipt.replayed(),
				receipt.version());
	}
}
