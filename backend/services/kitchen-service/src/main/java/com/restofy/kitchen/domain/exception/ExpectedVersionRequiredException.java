package com.restofy.kitchen.domain.exception;

/**
 * An availability command without the version the staff member decided on (K-2). Kitchen never reads or guesses it in
 * the user's place, so the command is refused before anything is stored or sent.
 */
public class ExpectedVersionRequiredException extends RuntimeException {

	public ExpectedVersionRequiredException() {
		super("An availability command needs the expectedVersion of the product as it was read");
	}
}
