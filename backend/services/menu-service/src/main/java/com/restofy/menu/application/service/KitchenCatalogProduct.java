package com.restofy.menu.application.service;

import com.restofy.menu.domain.enums.AvailabilityStatus;
import java.time.Instant;
import java.util.UUID;

/** Menu's current product and availability data. Publication remains separate from sale availability. */
public record KitchenCatalogProduct(UUID productId, String productName, AvailabilityStatus status,
        String reasonCode, String reasonText, Instant changedAt, long version, boolean published) {
}
