package com.restofy.kitchen.api.dto.request;

import com.restofy.kitchen.domain.enums.ProductAvailabilityStatus;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * Body of the availability change. Only these fields are read; the restaurant, the user and the time are never taken
 * from the body (a forged restaurantId, actor or changedAt is simply ignored). A missing or blank code / text means
 * "not given" and is stored and sent as {@code null} - nothing is invented in its place. Closing (OUT_OF_STOCK,
 * TEMPORARILY_CLOSED) needs a reason code (K-1, checked by {@code ProductAvailabilityService}: {@code 400
 * REASON_REQUIRED}); for AVAILABLE both stay optional. A text with an unpaired surrogate is refused: it cannot be
 * stored or sent as written. The formats are a subset of Menu's (Menu also accepts a one-letter code and line breaks
 * in the text), so Kitchen never sends a reason Menu would refuse.
 */
public record ChangeProductAvailabilityRequest(
		@NotNull ProductAvailabilityStatus status,
		@Pattern(regexp = "[A-Z][A-Z0-9_]{1,39}") String reasonCode,
		@Size(max = 500) @Pattern(regexp = "[^\\p{Cntrl}\\p{Cs}]*") String reasonText) {

	/** A blank code or description counts as none; surrounding blanks of a description are dropped. */
	public ChangeProductAvailabilityRequest {
		reasonCode = reasonCode == null || reasonCode.isBlank() ? null : reasonCode;
		reasonText = reasonText == null || reasonText.isBlank() ? null : reasonText.strip();
	}
}
