package com.restofy.kitchen.application.service;

import com.restofy.kitchen.application.port.MenuAvailabilityPort;

/**
 * A request towards Menu that did not succeed. {@code kind} says why; {@code code} is a short safe code. Nothing in
 * Kitchen was shown as changed. {@code UNAVAILABLE} means the Menu outcome is UNKNOWN, not that the change failed.
 *
 * <p>{@code confirmedEarlier}: Menu had already confirmed this very command; only the current attempt failed.
 * {@code closedListRead}: the failed request was reading the closed products, so nothing was to be changed.
 * {@code currentRead}: the failed request was reading one product's current availability (MENU-06); nothing was to be
 * changed. Its kind is PRODUCT_NOT_FOUND, AVAILABILITY_MISSING or UNAVAILABLE.
 * {@code earlierAttemptUnknown}: this attempt reached nothing (the Menu adapter is off), but an earlier attempt of the
 * same command may have reached Menu, so its outcome is still unknown.
 */
public class ProductAvailabilityException extends RuntimeException {

	private final MenuAvailabilityPort.Kind kind;
	private final String code;
	private final boolean confirmedEarlier;
	private final boolean closedListRead;
	private final boolean earlierAttemptUnknown;
	private final boolean currentRead;

	public ProductAvailabilityException(MenuAvailabilityPort.Kind kind, String code) {
		this(kind, code, false, false, false, false);
	}

	private ProductAvailabilityException(MenuAvailabilityPort.Kind kind, String code, boolean confirmedEarlier,
			boolean closedListRead, boolean earlierAttemptUnknown, boolean currentRead) {
		super("Product availability request failed: " + kind);
		this.kind = kind;
		this.code = code;
		this.confirmedEarlier = confirmedEarlier;
		this.closedListRead = closedListRead;
		this.earlierAttemptUnknown = earlierAttemptUnknown;
		this.currentRead = currentRead;
	}

	static ProductAvailabilityException afterEarlierConfirmation(MenuAvailabilityPort.Kind kind, String code) {
		return new ProductAvailabilityException(kind, code, true, false, false, false);
	}

	static ProductAvailabilityException closedListUnavailable(String code) {
		return new ProductAvailabilityException(MenuAvailabilityPort.Kind.UNAVAILABLE, code, false, true, false, false);
	}

	static ProductAvailabilityException afterUnknownEarlierAttempt(String code) {
		return new ProductAvailabilityException(MenuAvailabilityPort.Kind.UNAVAILABLE, code, false, false, true, false);
	}

	static ProductAvailabilityException currentReadFailed(MenuAvailabilityPort.Kind kind, String code) {
		return new ProductAvailabilityException(kind, code, false, false, false, true);
	}

	public MenuAvailabilityPort.Kind getKind() {
		return kind;
	}

	public String getCode() {
		return code;
	}

	public boolean isConfirmedEarlier() {
		return confirmedEarlier;
	}

	public boolean isClosedListRead() {
		return closedListRead;
	}

	public boolean isEarlierAttemptUnknown() {
		return earlierAttemptUnknown;
	}

	public boolean isCurrentRead() {
		return currentRead;
	}
}
