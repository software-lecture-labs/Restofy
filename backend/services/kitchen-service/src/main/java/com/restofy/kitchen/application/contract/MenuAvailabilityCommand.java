package com.restofy.kitchen.application.contract;

import com.restofy.kitchen.domain.enums.ProductAvailabilityStatus;

import java.util.UUID;

/**
 * What Kitchen asks the Menu service to do (sent by {@code HttpMenuClient} when configured). Restaurant and user come from
 * the verified principal only; {@code commandId} is the client's Idempotency-Key and Menu's idempotency key. In Menu's
 * canonical v1 the restaurant and the acting user are not request fields: they travel in the verified service identity.
 *
 * <p>{@code reasonCode} and {@code reasonText} are forwarded as staff gave them, {@code null} meaning "not given";
 * nothing is filled in. A closing command always carries a reason code: Kitchen refuses one without it before it is
 * recorded (K-1), as Menu does.
 *
 * <p>{@code expectedVersion} (K-2) is the availability version the staff member decided on. Kitchen requires it, never
 * reads or guesses it in the user's place, keeps the first one with the command record and sends exactly that on every
 * attempt; Menu refuses the command as {@code VERSION_CONFLICT} if the product has moved on, so a delayed older command
 * cannot overwrite a newer state.
 */
public record MenuAvailabilityCommand(
		UUID commandId,
		UUID restaurantId,
		UUID productId,
		ProductAvailabilityStatus targetStatus,
		String reasonCode,
		String reasonText,
		UUID requestedByUserId,
		Long expectedVersion) {
}
