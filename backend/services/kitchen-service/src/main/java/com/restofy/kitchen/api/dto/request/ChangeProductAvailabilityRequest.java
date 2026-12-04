package com.restofy.kitchen.api.dto.request;

import com.restofy.kitchen.api.support.StrictWholeLongDeserializer;
import com.restofy.kitchen.domain.enums.ProductAvailabilityStatus;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import tools.jackson.databind.annotation.JsonDeserialize;

/**
 * Body of the availability change. Only these fields are read; the restaurant, the user and the time are never taken
 * from the body (a forged restaurantId, actor or changedAt is simply ignored). A missing or blank code / text means
 * "not given" and is stored and sent as {@code null} - nothing is invented in its place. Closing (OUT_OF_STOCK,
 * TEMPORARILY_CLOSED) needs a reason code (K-1, checked by {@code ProductAvailabilityService}: {@code 400
 * REASON_REQUIRED}); for AVAILABLE both stay optional. A text with an unpaired surrogate is refused: it cannot be
 * stored or sent as written. The formats are a subset of Menu's (Menu also accepts a one-letter code and line breaks
 * in the text), so Kitchen never sends a reason Menu would refuse.
 *
 * <p>{@code expectedVersion} (K-2) is the availability version the staff member decided on, as read from
 * {@code GET /api/v1/kitchen/products/{productId}/availability} (or the closed list). It is required for every status
 * ({@code 400 EXPECTED_VERSION_REQUIRED} when missing) and read as a JSON whole number only: {@code 1.5}, {@code "1"} or a
 * number beyond the long range is a 400, never rounded or converted; a negative one is a 400 too.
 */
public record ChangeProductAvailabilityRequest(
		@NotNull ProductAvailabilityStatus status,
		@Pattern(regexp = "[A-Z][A-Z0-9_]{1,39}") String reasonCode,
		@Size(max = 500) @Pattern(regexp = "[^\\p{Cntrl}\\p{Cs}]*") String reasonText,
		@PositiveOrZero @JsonDeserialize(using = StrictWholeLongDeserializer.class) Long expectedVersion) {

	/** A blank code or description counts as none; surrounding blanks of a description are dropped. */
	public ChangeProductAvailabilityRequest {
		reasonCode = reasonCode == null || reasonCode.isBlank() ? null : reasonCode;
		reasonText = reasonText == null || reasonText.isBlank() ? null : reasonText.strip();
	}
}
