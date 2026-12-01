package com.restofy.kitchen.application.service;

import com.restofy.kitchen.api.dto.request.ChangeProductAvailabilityRequest;
import com.restofy.kitchen.application.contract.MenuAvailabilityCommand;
import com.restofy.kitchen.application.contract.MenuAvailabilityReceipt;
import com.restofy.kitchen.application.port.MenuAvailabilityPort;
import com.restofy.kitchen.domain.entity.ProductAvailabilityCommand;
import com.restofy.kitchen.domain.enums.CommandOutcome;
import com.restofy.kitchen.domain.exception.AvailabilityReasonRequiredException;
import com.restofy.kitchen.domain.exception.CommandIdConflictException;
import com.restofy.kitchen.domain.exception.ExpectedVersionRequiredException;
import com.restofy.kitchen.infrastructure.config.MenuIntegrationConfiguration;
import com.restofy.kitchen.infrastructure.persistence.repository.ProductAvailabilityCommandRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.NestedExceptionUtils;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.util.UUID;

/**
 * Asks the Menu service (the only author of product availability) to change a product's availability and reports
 * exactly what Menu confirmed. Kitchen keeps no availability of its own. Flow: short transaction to record the
 * command -> the Menu call with NO transaction and NO lock open -> short transaction to record the answer. A failure
 * is thrown only AFTER the answer was committed, so a rejection or an unknown outcome is always on record.
 *
 * <p>One command id is one business command. A repeat whose outcome is unknown or confirmed is sent to Menu again with
 * the same id and the same content; Menu answers it from its own durable record. A repeat of a REJECTED command is
 * answered from Kitchen's record and NOT sent: Menu keeps no record of a refusal, so sending it again could apply it
 * after the caller was told that it was refused. A command id used for a different intent is a conflict. Kitchen never
 * creates a command id and never retries on its own. An unknown outcome (Menu unreachable, not integrated,
 * unreliable answer) is never reported as success or as a rejection.
 *
 * <p>Closing a product needs a reason code (K-1, Menu's own rule). A closing command without one is refused before it
 * is recorded or sent; this also holds for the repeat of a command recorded without a code before K-1, which Menu
 * would refuse anyway. Reopening keeps Menu's rule: a reason is optional.
 *
 * <p>Every command carries the availability version it was decided on (K-2): required, never read or guessed here, part
 * of the command's content (the same key with another version is a conflict and is not sent), kept with the record and
 * sent unchanged on every attempt. Menu's VERSION_CONFLICT is a final refusal: Kitchen does not read the new version and
 * try again; the staff member reads the product and decides anew with a new key. A record from before K-2 has no
 * version; a repeat of it now always carries one, so it is a conflict and is never sent.
 *
 * <p>Menu's confirmation is the last word: it also settles a command that a parallel attempt had recorded as refused.
 * A parallel attempt whose answer is unknown turns such a refusal back into an unknown outcome, so that the next
 * repeat is sent and Menu can tell.
 */
@Service
public class ProductAvailabilityService {

	private static final Logger log = LoggerFactory.getLogger(ProductAvailabilityService.class);
	private static final String COMMAND_INDEX = "uq_product_availability_commands_command";
	static final String INCONSISTENT_RESPONSE = "INCONSISTENT_RESPONSE";
	static final String PORT_EXCEPTION = "PORT_EXCEPTION";

	private final ProductAvailabilityCommandRepository commands;
	private final MenuAvailabilityPort menu;
	private final TransactionTemplate tx;
	private final Clock clock;

	public ProductAvailabilityService(ProductAvailabilityCommandRepository commands, MenuAvailabilityPort menu,
			TransactionTemplate tx, Clock clock) {
		this.commands = commands;
		this.menu = menu;
		this.tx = tx;
		this.clock = clock;
	}

	/**
	 * The committed answer of one attempt: either Menu's receipt or the reason the command was not confirmed.
	 * {@code definitive} marks a failure that settles the command for good (a rejection by Menu).
	 */
	private record Settlement(MenuAvailabilityReceipt receipt, ProductAvailabilityException failure, boolean definitive) {
	}

	/** The command's record; {@code rejectedCode} is set when Menu had already refused it for good. */
	private record Registration(UUID recordId, String rejectedCode) {
	}

	public MenuAvailabilityReceipt change(UUID restaurantId, UUID actorUserId, UUID commandId, UUID productId,
			ChangeProductAvailabilityRequest request) {
		if (request.status().requiresReason() && request.reasonCode() == null) {
			throw new AvailabilityReasonRequiredException();
		}
		if (request.expectedVersion() == null) {
			throw new ExpectedVersionRequiredException();
		}
		MenuAvailabilityCommand command = new MenuAvailabilityCommand(commandId, restaurantId, productId, request.status(),
				request.reasonCode(), request.reasonText(), actorUserId, request.expectedVersion());

		Registration registration = registerOrLoad(command);
		if (registration.rejectedCode() != null) {
			throw new ProductAvailabilityException(rejectedKind(registration.rejectedCode()), registration.rejectedCode());
		}
		MenuAvailabilityPort.Result result = callMenu(command);
		Settlement settlement = tx.execute(status -> settle(registration.recordId(), command, result));
		if (settlement.failure() != null) {
			throw settlement.failure();
		}
		return settlement.receipt();
	}

	/**
	 * Records (or finds) the command and counts this attempt to reach Menu. A parallel request with the same command id
	 * may win the insert; the loser's transaction is aborted by PostgreSQL, so it runs once more and then finds the
	 * winner's row.
	 */
	private Registration registerOrLoad(MenuAvailabilityCommand command) {
		try {
			return tx.execute(status -> register(command));
		} catch (DataIntegrityViolationException e) {
			if (!isCommandIndex(e)) {
				throw e;
			}
			return tx.execute(status -> register(command));
		}
	}

	private Registration register(MenuAvailabilityCommand command) {
		ProductAvailabilityCommand commandRecord = commands.findByRestaurantIdAndCommandId(command.restaurantId(), command.commandId())
				.orElse(null);
		if (commandRecord == null) {
			ProductAvailabilityCommand.Request newCommand = new ProductAvailabilityCommand.Request(command.restaurantId(),
					command.commandId(), command.productId(), command.targetStatus(), command.reasonCode(), command.reasonText(),
					command.requestedByUserId(), clock.instant(), command.expectedVersion());
			commandRecord = commands.saveAndFlush(ProductAvailabilityCommand.request(newCommand));
		} else {
			checkSameIntent(commandRecord, command);
			if (commandRecord.getOutcome() == CommandOutcome.REJECTED) {
				return new Registration(commandRecord.getId(), commandRecord.getOutcomeCode());
			}
		}
		commands.recordAttempt(commandRecord.getId(), clock.instant());
		return new Registration(commandRecord.getId(), null);
	}

	private ProductAvailabilityCommand checkSameIntent(ProductAvailabilityCommand commandRecord, MenuAvailabilityCommand command) {
		if (!commandRecord.isSameCommand(command.productId(), command.targetStatus(), command.reasonCode(), command.reasonText(),
				command.expectedVersion(), command.requestedByUserId())) {
			throw new CommandIdConflictException();
		}
		return commandRecord;
	}

	/** An exception, a missing or an inconsistent answer is an unknown outcome, never a success. */
	private MenuAvailabilityPort.Result callMenu(MenuAvailabilityCommand command) {
		try {
			MenuAvailabilityPort.Result result = menu.change(command);
			return result == null || result.kind() == null ? MenuAvailabilityPort.Result.unavailable("NO_RESULT") : result;
		} catch (RuntimeException _) {
			return MenuAvailabilityPort.Result.unavailable(PORT_EXCEPTION);
		}
	}

	/**
	 * Writes what Menu answered with conditional updates, then reports what is on record. A receipt always wins: it is
	 * Menu's proof that it accepted this command. Otherwise an earlier confirmation is never turned into a rejection,
	 * and a rejection stored by a parallel attempt is what this attempt reports too.
	 */
	private Settlement settle(UUID recordId, MenuAvailabilityCommand command, MenuAvailabilityPort.Result result) {
		Settlement answer = judge(command, result);
		if (answer.receipt() != null) {
			if (commands.findById(recordId).orElseThrow().getOutcome() == CommandOutcome.REJECTED) {
				log.warn("Menu confirmed a command that a parallel attempt had recorded as refused: restaurantId={} productId={}",
						command.restaurantId(), command.productId());
			}
			// confirmed_at is the time Kitchen first recorded the confirmation: Menu's receipt carries no time.
			commands.confirm(recordId, clock.instant());
			return answer;
		}
		if (MenuIntegrationConfiguration.NOT_INTEGRATED.equals(answer.failure().getCode())
				&& earlierAttemptMayHaveReachedMenu(commands.findById(recordId).orElseThrow())) {
			// This attempt reached nothing, but an earlier one may have been applied: keep that earlier code on record
			// and never say "nothing was changed".
			return new Settlement(null, ProductAvailabilityException.afterUnknownEarlierAttempt(answer.failure().getCode()), false);
		}
		if (answer.definitive()) {
			commands.reject(recordId, answer.failure().getCode());
		} else if (answer.failure().getKind() == MenuAvailabilityPort.Kind.UNAVAILABLE
				&& commands.reopen(recordId, answer.failure().getCode()) == 1) {
			// A refused command is never sent again, so this attempt started before the refusal was stored. Its answer
			// is unknown and Menu keeps no record of a refusal: it may have been applied after all.
			log.warn("An attempt of a refused command got no reliable answer; its outcome is unknown again: "
					+ "restaurantId={} productId={}", command.restaurantId(), command.productId());
		} else {
			commands.markUnconfirmed(recordId, answer.failure().getCode());
		}
		ProductAvailabilityCommand stored = commands.findById(recordId).orElseThrow();
		if (stored.getOutcome() == CommandOutcome.CONFIRMED) {
			ProductAvailabilityException failed = answer.failure();
			return new Settlement(null,
					ProductAvailabilityException.afterEarlierConfirmation(failed.getKind(), failed.getCode()),
					answer.definitive());
		}
		if (stored.getOutcome() == CommandOutcome.REJECTED) {
			return failure(rejectedKind(stored.getOutcomeCode()), stored.getOutcomeCode(), true);
		}
		return answer;
	}

	/**
	 * An unconfirmed command whose earlier attempt either ended with anything but "not integrated" or has not recorded its
	 * answer yet (more than one attempt counted, no code): that attempt may have reached Menu. The first attempt, and one
	 * after attempts that were all "not integrated", reached nothing.
	 */
	private static boolean earlierAttemptMayHaveReachedMenu(ProductAvailabilityCommand stored) {
		if (stored.getOutcome() != CommandOutcome.UNCONFIRMED) {
			return false;
		}
		String earlier = stored.getOutcomeCode();
		return earlier == null ? stored.getAttemptCount() > 1 : !MenuIntegrationConfiguration.NOT_INTEGRATED.equals(earlier);
	}

	/** What Menu's answer means for this command. An inconsistent or mismatching confirmation is never a success. */
	private static Settlement judge(MenuAvailabilityCommand command, MenuAvailabilityPort.Result result) {
		if (result.kind() == MenuAvailabilityPort.Kind.CONFIRMED) {
			MenuAvailabilityReceipt receipt = result.receipt();
			if (receipt == null || !receipt.confirms(command.targetStatus())) {
				// A receipt, first or replayed, names the status the command asked for: anything else is unreliable.
				log.warn("Menu answer inconsistent: restaurantId={} productId={}", command.restaurantId(), command.productId());
				return failure(MenuAvailabilityPort.Kind.UNAVAILABLE, INCONSISTENT_RESPONSE, false);
			}
			return new Settlement(receipt, null, false);
		}
		if (result.kind().isFinalRejection()) {
			return failure(result.kind(), result.kind().name(), true);
		}
		return failure(result.kind(), safe(result.errorCode()), false);
	}

	private static Settlement failure(MenuAvailabilityPort.Kind kind, String code, boolean definitive) {
		return new Settlement(null, new ProductAvailabilityException(kind, code), definitive);
	}

	private static MenuAvailabilityPort.Kind rejectedKind(String storedCode) {
		try {
			return MenuAvailabilityPort.Kind.valueOf(storedCode);
		} catch (RuntimeException _) {
			return MenuAvailabilityPort.Kind.INVALID_COMMAND;
		}
	}

	private static boolean isCommandIndex(DataIntegrityViolationException e) {
		return String.valueOf(NestedExceptionUtils.getMostSpecificCause(e).getMessage()).contains(COMMAND_INDEX);
	}

	/** Only a short, harmless code is kept or shown: never a message, address or token. */
	static String safe(String code) {
		if (code == null || code.isBlank()) {
			return "UNKNOWN";
		}
		String cleaned = code.replaceAll("[^A-Za-z0-9_.-]", "_");
		return cleaned.length() > 80 ? cleaned.substring(0, 80) : cleaned;
	}
}
