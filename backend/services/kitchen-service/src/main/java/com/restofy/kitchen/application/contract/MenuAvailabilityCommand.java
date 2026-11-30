package com.restofy.kitchen.application.contract;

import com.restofy.kitchen.domain.enums.ProductAvailabilityStatus;

import java.util.UUID;

/**
 * What Kitchen asks the Menu service to do (sent by {@code HttpMenuClient} when configured). Restaurant and user come from
 * the verified principal only; {@code commandId} is the client's Idempotency-Key and Menu's idempotency key. In Menu's
 * canonical v1 the restaurant and the acting user are not request fields: they travel in the verified service identity.
 *
 * <p>{@code reasonCode} and {@code reasonText} are forwarded as staff gave them, {@code null} meaning "no reason
 * given"; nothing is filled in. Menu as it stands requires a reason code to close a product and rejects such a command
 * without one (ADR-MENU-002); whether Kitchen must require one too is an open product decision. Menu's optional
 * {@code expectedVersion} is not sent, so a delayed older command can still overwrite a newer state.
 */
public record MenuAvailabilityCommand(
		UUID commandId,
		UUID restaurantId,
		UUID productId,
		ProductAvailabilityStatus targetStatus,
		String reasonCode,
		String reasonText,
		UUID requestedByUserId) {
}
