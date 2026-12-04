package com.restofy.kitchen.application.contract;

import com.restofy.kitchen.domain.enums.ProductAvailabilityStatus;
import java.time.Instant;
import java.util.UUID;

public record MenuCatalogProduct(UUID productId, String productName, ProductAvailabilityStatus status,
		String reasonCode, String reasonText, Instant changedAt, long version, boolean published) {
}
