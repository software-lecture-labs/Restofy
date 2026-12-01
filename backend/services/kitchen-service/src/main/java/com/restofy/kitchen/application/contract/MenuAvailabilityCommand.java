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
 * recorded (K-1), as Menu does. Menu's optional {@code expectedVersion} is not sent yet: K-2 decided that it must be,
 * but keeping the first version of a command needs a column in Kitchen's command record and Kitchen has no free
 * migration number (V81-V90 are used). Until then a delayed older command can still overwrite a newer state.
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
