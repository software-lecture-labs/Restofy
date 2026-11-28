package com.restofy.kitchen.application.contract;

import com.restofy.kitchen.domain.enums.ProductAvailabilityStatus;

/**
 * Menu's receipt for an accepted availability command: exactly the four fields of its canonical v1 response
 * (ADR-MENU-002, Menu README). It carries no product id, time, actor or publication flag, and Kitchen adds none.
 *
 * <p>{@code replayed} means this command id had been accepted before: nothing was applied again and {@code outcome},
 * {@code status} and {@code version} are those of that first execution. It is a historical answer, not the product's
 * state now. {@code version} is the product's availability version. The boxed types let a missing field be told apart
 * from {@code false} or {@code 0}: a receipt with any field missing is not a confirmation.
 */
public record MenuAvailabilityReceipt(MenuCommandOutcome outcome, Boolean replayed, ProductAvailabilityStatus status,
		Long version) {

	/** Does this receipt answer a command that asked for {@code target}? */
	public boolean confirms(ProductAvailabilityStatus target) {
		return outcome != null && replayed != null && status == target && version != null && version >= 0;
	}
}
