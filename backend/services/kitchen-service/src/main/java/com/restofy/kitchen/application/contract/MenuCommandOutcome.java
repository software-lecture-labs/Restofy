package com.restofy.kitchen.application.contract;

/**
 * What Menu says an accepted availability command did (Menu's canonical v1 receipt, ADR-MENU-002). Not to be confused
 * with {@code domain.enums.CommandOutcome}, which is what Kitchen has on record about its own attempt.
 */
public enum MenuCommandOutcome {
	/** The product's availability changed. */
	APPLIED,
	/** The product was already in that status with the same reason: accepted and recorded, nothing changed. */
	NO_CHANGE
}
