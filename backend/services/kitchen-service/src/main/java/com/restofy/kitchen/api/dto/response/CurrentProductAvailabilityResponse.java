package com.restofy.kitchen.api.dto.response;

import com.restofy.kitchen.application.contract.MenuProductAvailability;
import com.restofy.kitchen.domain.enums.ProductAvailabilityStatus;

import java.util.UUID;

/**
 * One product's current availability as the Menu service answered it just now (MENU-06). {@code version} is what the next
 * availability command for this product carries as {@code expectedVersion} (K-2).
 */
public record CurrentProductAvailabilityResponse(UUID productId, ProductAvailabilityStatus status, long version) {

	public static CurrentProductAvailabilityResponse from(MenuProductAvailability availability) {
		return new CurrentProductAvailabilityResponse(availability.productId(), availability.status(), availability.version());
	}
}
