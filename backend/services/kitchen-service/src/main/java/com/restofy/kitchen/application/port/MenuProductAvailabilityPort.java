package com.restofy.kitchen.application.port;

import com.restofy.kitchen.application.contract.MenuProductAvailability;

import java.util.UUID;

/**
 * Reads one product's current availability and version from the Menu service, the only source of truth (MENU-06), so
 * that a staff member can decide on a command with the version they saw (K-2). The production adapter is
 * {@code HttpMenuClient}, used only when Kitchen's Menu caller key is configured; otherwise the default bean answers
 * {@code MENU_NOT_INTEGRATED}.
 *
 * <p>Contract an adapter must honour: only the given restaurant; an answer about another product is not an answer; an
 * unknown or foreign product is {@link Kind#PRODUCT_NOT_FOUND}, a product without an availability record
 * {@link Kind#AVAILABILITY_MISSING}; any timeout, connection problem, 5xx or unknown answer is
 * {@link Result#unavailable(String)}; no retry and no cache of its own.
 */
public interface MenuProductAvailabilityPort {

	Result read(UUID restaurantId, UUID productId);

	/** What Menu definitively said about the product. */
	enum Kind {
		FOUND,
		PRODUCT_NOT_FOUND,
		AVAILABILITY_MISSING,
		/** Menu could not be asked or did not answer reliably: nothing is known. */
		UNAVAILABLE
	}

	/** The product's availability ({@link Kind#FOUND} only) or a short safe error code. */
	record Result(Kind kind, MenuProductAvailability availability, String errorCode) {

		public static Result found(MenuProductAvailability availability) {
			return new Result(Kind.FOUND, availability, null);
		}

		public static Result refused(Kind kind) {
			return new Result(kind, null, kind.name());
		}

		public static Result unavailable(String errorCode) {
			return new Result(Kind.UNAVAILABLE, null, errorCode);
		}
	}
}
