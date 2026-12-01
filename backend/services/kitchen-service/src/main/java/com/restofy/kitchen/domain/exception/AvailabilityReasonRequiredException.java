package com.restofy.kitchen.domain.exception;

/**
 * A product is to be closed (OUT_OF_STOCK or TEMPORARILY_CLOSED) without a reason code. Menu requires one to close a
 * product and Kitchen never invents one, so the command is refused before anything is stored or sent (K-1).
 */
public class AvailabilityReasonRequiredException extends RuntimeException {

	public AvailabilityReasonRequiredException() {
		super("Closing a product needs a reason code");
	}
}
