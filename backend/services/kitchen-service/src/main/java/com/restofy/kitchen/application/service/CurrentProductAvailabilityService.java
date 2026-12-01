package com.restofy.kitchen.application.service;

import com.restofy.kitchen.application.contract.MenuProductAvailability;
import com.restofy.kitchen.application.port.MenuAvailabilityPort;
import com.restofy.kitchen.application.port.MenuProductAvailabilityPort;
import org.springframework.stereotype.Service;

import java.util.UUID;

/**
 * Reads one product's current availability and version from the Menu service (MENU-06), so that a staff member decides
 * on a command with the version they saw (K-2). Nothing is stored or cached and no database transaction is involved. If
 * Menu cannot answer reliably the result is an error, never an assumed state or version.
 */
@Service
public class CurrentProductAvailabilityService {

	private final MenuProductAvailabilityPort menu;

	public CurrentProductAvailabilityService(MenuProductAvailabilityPort menu) {
		this.menu = menu;
	}

	public MenuProductAvailability current(UUID restaurantId, UUID productId) {
		MenuProductAvailabilityPort.Result result = ask(restaurantId, productId);
		return switch (result.kind() == null ? MenuProductAvailabilityPort.Kind.UNAVAILABLE : result.kind()) {
			case FOUND -> {
				MenuProductAvailability availability = result.availability();
				if (availability == null || !productId.equals(availability.productId()) || availability.status() == null
						|| availability.version() < 0) {
					throw ProductAvailabilityException.currentReadFailed(MenuAvailabilityPort.Kind.UNAVAILABLE,
							ProductAvailabilityService.INCONSISTENT_RESPONSE);
				}
				yield availability;
			}
			case PRODUCT_NOT_FOUND -> throw ProductAvailabilityException.currentReadFailed(
					MenuAvailabilityPort.Kind.PRODUCT_NOT_FOUND, "PRODUCT_NOT_FOUND");
			case AVAILABILITY_MISSING -> throw ProductAvailabilityException.currentReadFailed(
					MenuAvailabilityPort.Kind.AVAILABILITY_MISSING, "AVAILABILITY_MISSING");
			case UNAVAILABLE -> throw ProductAvailabilityException.currentReadFailed(MenuAvailabilityPort.Kind.UNAVAILABLE,
					ProductAvailabilityService.safe(result.errorCode()));
		};
	}

	/** An exception or a missing answer is "Menu could not be asked", not a state. */
	private MenuProductAvailabilityPort.Result ask(UUID restaurantId, UUID productId) {
		try {
			MenuProductAvailabilityPort.Result result = menu.read(restaurantId, productId);
			return result == null ? MenuProductAvailabilityPort.Result.unavailable("NO_RESULT") : result;
		} catch (RuntimeException _) {
			return MenuProductAvailabilityPort.Result.unavailable(ProductAvailabilityService.PORT_EXCEPTION);
		}
	}
}
