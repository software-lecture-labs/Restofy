package com.restofy.kitchen.application.port;

import com.restofy.kitchen.application.contract.MenuAvailabilityCommand;
import com.restofy.kitchen.application.contract.MenuAvailabilityReceipt;

/**
 * Boundary towards the Menu service, the single author of product availability. The production adapter is
 * {@code HttpMenuClient} (Menu's signed internal endpoint, ADR-MENU-010). It is used only when Kitchen's Menu caller
 * key is configured; otherwise the default bean answers {@link Kind#UNAVAILABLE} ("MENU_NOT_INTEGRATED") and Kitchen
 * never reports a product as closed.
 *
 * <p>The result kinds follow what Menu's command handler really does (ADR-MENU-002). Contract an adapter must honour:
 * {@link Kind#CONFIRMED} only with Menu's complete receipt for THIS command id; a rejection kind only when Menu itself
 * said so about this command (Menu keeps no record of a rejected command); {@link Kind#CALLER_REFUSED} when Menu did
 * not accept Kitchen as a caller, so this attempt did nothing; any timeout, connection problem, 5xx, unreadable or
 * unknown answer is {@link Kind#UNAVAILABLE} (outcome unknown, never success, never a rejection). The adapter sends the
 * command it is given unchanged, does not retry on its own and holds no database lock while it works.
 */
public interface MenuAvailabilityPort {

	Result change(MenuAvailabilityCommand command);

	enum Kind {
		/** Menu accepted the command: the receipt says whether it changed anything and whether it is a replay. */
		CONFIRMED(false),
		/** Unknown product, or a product of another restaurant. */
		PRODUCT_NOT_FOUND(true),
		/** The product exists but Menu has no availability record for it. */
		AVAILABILITY_MISSING(true),
		/** Menu rejected the command content (for example a reason code it does not accept). */
		INVALID_COMMAND(true),
		/** The same command id was already used by Menu for a different command. */
		COMMAND_CONFLICT(true),
		/** A conditional (version) update lost against a newer Menu state. */
		VERSION_CONFLICT(true),
		/** Menu did not accept Kitchen as a caller (authentication or authorization). This attempt did nothing. */
		CALLER_REFUSED(false),
		/** Menu cannot be reached or did not answer reliably: the outcome is UNKNOWN. */
		UNAVAILABLE(false);

		private final boolean finalRejection;

		Kind(boolean finalRejection) {
			this.finalRejection = finalRejection;
		}

		/** Menu refused this command itself: it is settled, and a new decision needs a new command id. */
		public boolean isFinalRejection() {
			return finalRejection;
		}
	}

	/** {@code errorCode} is a short safe code, never a message, address or token. */
	record Result(Kind kind, MenuAvailabilityReceipt receipt, String errorCode) {

		public static Result confirmed(MenuAvailabilityReceipt receipt) {
			return new Result(Kind.CONFIRMED, receipt, null);
		}

		public static Result rejected(Kind kind, String errorCode) {
			return new Result(kind, null, errorCode);
		}

		public static Result unavailable(String errorCode) {
			return new Result(Kind.UNAVAILABLE, null, errorCode);
		}
	}
}
