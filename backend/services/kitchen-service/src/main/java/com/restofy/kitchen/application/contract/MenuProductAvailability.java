package com.restofy.kitchen.application.contract;

import com.restofy.kitchen.domain.enums.ProductAvailabilityStatus;

import java.util.UUID;

/**
 * One product's current availability as the Menu service answered it (MENU-06): its status and the availability version
 * a command's {@code expectedVersion} is compared with (K-2). Kitchen keeps no copy of it.
 */
public record MenuProductAvailability(UUID productId, ProductAvailabilityStatus status, long version) {
}
