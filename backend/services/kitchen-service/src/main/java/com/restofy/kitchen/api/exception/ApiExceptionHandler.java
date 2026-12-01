package com.restofy.kitchen.api.exception;

import com.restofy.kitchen.application.port.MenuAvailabilityPort;
import com.restofy.kitchen.application.service.ProductAvailabilityException;
import com.restofy.kitchen.domain.exception.AvailabilityReasonRequiredException;
import com.restofy.kitchen.domain.exception.CancellationAlreadyAnsweredException;
import com.restofy.kitchen.domain.exception.CancellationAlreadyRequestedException;
import com.restofy.kitchen.domain.exception.OrderCancellationAwaitingAnswerException;
import com.restofy.kitchen.domain.exception.OrderCancellationNotFoundException;
import com.restofy.kitchen.domain.exception.CommandIdConflictException;
import com.restofy.kitchen.domain.exception.ExpectedVersionRequiredException;
import com.restofy.kitchen.domain.exception.InvalidKitchenTransitionException;
import com.restofy.kitchen.domain.exception.InvalidReasonTextException;
import com.restofy.kitchen.domain.exception.OrderCancellationClosedException;
import com.restofy.kitchen.domain.exception.OrderCancellationUndecidedException;
import com.restofy.kitchen.domain.exception.InvalidStockReferenceException;
import com.restofy.kitchen.domain.exception.KitchenOrderNotFoundException;
import com.restofy.kitchen.infrastructure.config.MenuIntegrationConfiguration;
import com.restofy.kitchen.infrastructure.security.StaffAuthUnavailableException;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

/**
 * Renders standard MVC failures (bad parameter, type mismatch, validation, unsupported method) as RFC 9457
 * ProblemDetail without stack traces or internals. Authentication/authorization failures (401/403) are produced
 * by the security filter chain before reaching this advice; only "Auth could not be asked" (503) is rendered here.
 *
 * <p>Conflicts the client must resolve are 409 with a machine-readable {@code code}; a transient lock timeout is a
 * different thing (503 + Retry-After + {@code code=ORDER_BUSY}), so clients can retry the one and not the other.
 */
@RestControllerAdvice
public class ApiExceptionHandler extends ResponseEntityExceptionHandler {

	public static final String CODE = "code";
	public static final String RETRYABLE = "retryable";
	public static final String ORDER_STATE_CONFLICT = "ORDER_STATE_CONFLICT";
	public static final String COMMAND_ID_CONFLICT = "COMMAND_ID_CONFLICT";
	public static final String CONCURRENT_MODIFICATION = "CONCURRENT_MODIFICATION";
	public static final String ORDER_BUSY = "ORDER_BUSY";
	public static final String CANCELLATION_ALREADY_REQUESTED = "CANCELLATION_ALREADY_REQUESTED";
	public static final String CANCELLATION_ALREADY_ANSWERED = "CANCELLATION_ALREADY_ANSWERED";
	public static final String ORDER_CANCELLATION_AWAITING_ANSWER = "ORDER_CANCELLATION_AWAITING_ANSWER";
	public static final String ORDER_CANCELLATION_CLOSED = "ORDER_CANCELLATION_CLOSED";
	public static final String ORDER_CANCELLATION_UNDECIDED = "ORDER_CANCELLATION_UNDECIDED";
	public static final String INVALID_STOCK_REFERENCE = "INVALID_STOCK_REFERENCE";
	public static final String INVALID_REASON_TEXT = "INVALID_REASON_TEXT";
	public static final String REASON_REQUIRED = "REASON_REQUIRED";
	public static final String EXPECTED_VERSION_REQUIRED = "EXPECTED_VERSION_REQUIRED";
	public static final String AVAILABILITY_CONFLICT = "AVAILABILITY_CONFLICT";
	public static final String MENU_UNAVAILABLE = "MENU_UNAVAILABLE";
	public static final String AVAILABILITY_MISSING = "AVAILABILITY_MISSING";
	public static final String MENU_CALLER_REFUSED = "MENU_CALLER_REFUSED";
	public static final String COMMAND_ALREADY_CONFIRMED = "COMMAND_ALREADY_CONFIRMED";
	public static final String AUTH_UNAVAILABLE = "AUTH_UNAVAILABLE";

	/** Seconds a client should wait before retrying a busy order. */
	static final String RETRY_AFTER_SECONDS = "2";

	/** The security filter could not verify the staff session with Auth: the request was not processed at all. */
	@ExceptionHandler(StaffAuthUnavailableException.class)
	ResponseEntity<ProblemDetail> staffAuthUnavailable() {
		ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.SERVICE_UNAVAILABLE,
				"Staff authentication is currently unavailable; the request was not processed");
		problem.setProperty(CODE, AUTH_UNAVAILABLE);
		problem.setProperty(RETRYABLE, true);
		return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
				.header(HttpHeaders.RETRY_AFTER, RETRY_AFTER_SECONDS)
				.body(problem);
	}

	@ExceptionHandler(KitchenOrderNotFoundException.class)
	ProblemDetail orderNotFound(KitchenOrderNotFoundException e) {
		return ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, e.getMessage());
	}

	/** A command that the order's current status does not allow. Nothing was changed. Retrying will not help. */
	@ExceptionHandler(InvalidKitchenTransitionException.class)
	ProblemDetail invalidTransition(InvalidKitchenTransitionException e) {
		ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, e.getMessage());
		problem.setProperty(CODE, ORDER_STATE_CONFLICT);
		problem.setProperty("currentStatus", e.getCurrentStatus().name());
		problem.setProperty(RETRYABLE, false);
		return problem;
	}

	/** The Idempotency-Key belongs to a different command (other order, other actor or other transition). */
	@ExceptionHandler(CommandIdConflictException.class)
	ProblemDetail commandIdConflict(CommandIdConflictException e) {
		ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, e.getMessage());
		problem.setProperty(CODE, COMMAND_ID_CONFLICT);
		problem.setProperty(RETRYABLE, false);
		return problem;
	}

	/** The stock reference of a cancellation request does not fit the reason or this order. Nothing was stored. */
	@ExceptionHandler(InvalidStockReferenceException.class)
	ProblemDetail invalidStockReference(InvalidStockReferenceException e) {
		ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, e.getMessage());
		problem.setProperty(CODE, INVALID_STOCK_REFERENCE);
		problem.setProperty(RETRYABLE, false);
		return problem;
	}

	/** A product is to be closed without a reason code (K-1). Nothing was stored and nothing was sent to Menu. */
	@ExceptionHandler(AvailabilityReasonRequiredException.class)
	ProblemDetail availabilityReasonRequired(AvailabilityReasonRequiredException e) {
		ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, e.getMessage());
		problem.setProperty(CODE, REASON_REQUIRED);
		problem.setProperty(RETRYABLE, false);
		return problem;
	}

	/** An availability command without the version it was decided on (K-2). Nothing was stored or sent to Menu. */
	@ExceptionHandler(ExpectedVersionRequiredException.class)
	ProblemDetail expectedVersionRequired(ExpectedVersionRequiredException e) {
		ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, e.getMessage());
		problem.setProperty(CODE, EXPECTED_VERSION_REQUIRED);
		problem.setProperty(RETRYABLE, false);
		return problem;
	}

	/** A request with the reason OTHER has no usable explanation. Nothing was stored; the text is not repeated back. */
	@ExceptionHandler(InvalidReasonTextException.class)
	ProblemDetail invalidReasonText(InvalidReasonTextException e) {
		ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, e.getMessage());
		problem.setProperty(CODE, INVALID_REASON_TEXT);
		problem.setProperty(RETRYABLE, false);
		return problem;
	}

	/** The order's cancellation request is still waiting for the Order service: a second request is refused. */
	@ExceptionHandler(CancellationAlreadyRequestedException.class)
	ProblemDetail cancellationAlreadyRequested(CancellationAlreadyRequestedException e) {
		ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, e.getMessage());
		problem.setProperty(CODE, CANCELLATION_ALREADY_REQUESTED);
		problem.setProperty(RETRYABLE, false);
		return problem;
	}

	/** No such Order service request for this order in the caller's restaurant (same answer for another restaurant). */
	@ExceptionHandler(OrderCancellationNotFoundException.class)
	ProblemDetail orderCancellationNotFound(OrderCancellationNotFoundException e) {
		return ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, e.getMessage());
	}

	/** The Order service's own request for this order waits for the kitchen's answer. Nothing was stored. */
	@ExceptionHandler(OrderCancellationAwaitingAnswerException.class)
	ProblemDetail orderCancellationAwaitingAnswer(OrderCancellationAwaitingAnswerException e) {
		ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, e.getMessage());
		problem.setProperty(CODE, ORDER_CANCELLATION_AWAITING_ANSWER);
		problem.setProperty(RETRYABLE, false);
		return problem;
	}

	/** The kitchen has already answered this request. Nothing was changed. */
	@ExceptionHandler(CancellationAlreadyAnsweredException.class)
	ProblemDetail cancellationAlreadyAnswered(CancellationAlreadyAnsweredException e) {
		ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, e.getMessage());
		problem.setProperty(CODE, CANCELLATION_ALREADY_ANSWERED);
		problem.setProperty(RETRYABLE, false);
		return problem;
	}

	/** The Order service has already decided this request. Nothing was changed. */
	@ExceptionHandler(OrderCancellationClosedException.class)
	ProblemDetail orderCancellationClosed(OrderCancellationClosedException e) {
		ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, e.getMessage());
		problem.setProperty(CODE, ORDER_CANCELLATION_CLOSED);
		problem.setProperty(RETRYABLE, false);
		return problem;
	}

	/** The order cannot become READY while its cancellation is open; the same command works once it is decided. */
	@ExceptionHandler(OrderCancellationUndecidedException.class)
	ProblemDetail orderCancellationUndecided(OrderCancellationUndecidedException e) {
		ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, e.getMessage());
		problem.setProperty(CODE, ORDER_CANCELLATION_UNDECIDED);
		problem.setProperty(RETRYABLE, true);
		return problem;
	}

	/** Lost an optimistic-lock race: the order changed under this request. Nothing was changed by it; reload first. */
	@ExceptionHandler(ObjectOptimisticLockingFailureException.class)
	ProblemDetail concurrentModification() {
		ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT,
				"The order was changed by another request; reload it before deciding what to do");
		problem.setProperty(CODE, CONCURRENT_MODIFICATION);
		problem.setProperty(RETRYABLE, true);
		return problem;
	}

	/**
	 * A request towards Menu that did not succeed. Nothing in Kitchen was shown as changed. {@code retryable} is about
	 * the SAME request with the SAME Idempotency-Key: a refusal by Menu is final for that key, so it is never
	 * retryable; a new decision needs a new key. 503 {@code MENU_UNAVAILABLE} means the outcome at Menu is UNKNOWN.
	 */
	@ExceptionHandler(ProductAvailabilityException.class)
	ResponseEntity<ProblemDetail> availabilityFailed(ProductAvailabilityException e) {
		if (e.isClosedListRead()) {
			return closedListUnavailable(e.getCode());
		}
		if (e.isCurrentRead()) {
			return currentReadFailed(e);
		}
		if (e.isConfirmedEarlier() && e.getKind().isFinalRejection()) {
			return problem(HttpStatus.CONFLICT, COMMAND_ALREADY_CONFIRMED, false,
					"The Menu service confirmed this command earlier and now answers it differently. "
							+ "Check the closed products before deciding on a new command");
		}
		return switch (e.getKind()) {
			case PRODUCT_NOT_FOUND -> problem(HttpStatus.NOT_FOUND, "PRODUCT_NOT_FOUND", false, "Product not found");
			case AVAILABILITY_MISSING -> problem(HttpStatus.CONFLICT, AVAILABILITY_MISSING, false,
					"The Menu service has no availability record for this product; the command was refused");
			case INVALID_COMMAND -> problem(HttpStatus.BAD_REQUEST, "INVALID_COMMAND", false,
					"The Menu service rejected the command; nothing was changed. "
							+ "A corrected command needs a new Idempotency-Key");
			case COMMAND_CONFLICT -> problem(HttpStatus.CONFLICT, COMMAND_ID_CONFLICT, false,
					"The Idempotency-Key was already used for a different command");
			case VERSION_CONFLICT -> problem(HttpStatus.CONFLICT, AVAILABILITY_CONFLICT, false,
					"The product changed in the Menu service meanwhile and the command was refused. Check the product "
							+ "before deciding; a new command needs a new Idempotency-Key");
			case CALLER_REFUSED -> problem(HttpStatus.SERVICE_UNAVAILABLE, MENU_CALLER_REFUSED, true,
					"The Menu service did not accept Kitchen as a caller; this attempt changed nothing. An earlier "
							+ "attempt of the same command may have been applied: repeat it with the same Idempotency-Key "
							+ "once the service identity is fixed");
			case CONFIRMED, UNAVAILABLE -> outcomeUnknown(e);
		};
	}

	/** No reliable answer about a change: not a success, not a failure. */
	private static ResponseEntity<ProblemDetail> outcomeUnknown(ProductAvailabilityException e) {
		if (e.isEarlierAttemptUnknown()) {
			return retryLater(MENU_UNAVAILABLE, "The Menu service cannot be reached now, and an earlier attempt of this command "
					+ "may or may not have been applied. Retry with the same Idempotency-Key later or check the product");
		}
		if (MenuIntegrationConfiguration.NOT_INTEGRATED.equals(e.getCode()) && !e.isConfirmedEarlier()) {
			return problem(HttpStatus.SERVICE_UNAVAILABLE, MenuIntegrationConfiguration.NOT_INTEGRATED, false,
					"The Menu service is not integrated yet; nothing was changed");
		}
		return retryLater(MENU_UNAVAILABLE, e.isConfirmedEarlier()
				? "The Menu service confirmed this command earlier, but its answer could not be read again now. "
						+ "Retrying with the same Idempotency-Key is safe"
				: "The outcome at the Menu service is unknown: the change may or may not have been applied. "
						+ "Retry with the same Idempotency-Key or check the product");
	}

	/** A read that failed: never an empty list, and nothing was to be changed. */
	private static ResponseEntity<ProblemDetail> closedListUnavailable(String code) {
		if (MenuIntegrationConfiguration.NOT_INTEGRATED.equals(code)) {
			return problem(HttpStatus.SERVICE_UNAVAILABLE, MenuIntegrationConfiguration.NOT_INTEGRATED, false,
					"The Menu service is not integrated yet; the closed products are unknown");
		}
		return retryLater(MENU_UNAVAILABLE,
				"The closed products could not be read from the Menu service. This does not mean that nothing is closed");
	}

	/** The one-product read (MENU-06) failed: nothing was to be changed and nothing is assumed about the product. */
	private static ResponseEntity<ProblemDetail> currentReadFailed(ProductAvailabilityException e) {
		if (e.getKind() == MenuAvailabilityPort.Kind.PRODUCT_NOT_FOUND) {
			return problem(HttpStatus.NOT_FOUND, "PRODUCT_NOT_FOUND", false, "Product not found");
		}
		if (e.getKind() == MenuAvailabilityPort.Kind.AVAILABILITY_MISSING) {
			return problem(HttpStatus.CONFLICT, AVAILABILITY_MISSING, false,
					"The Menu service has no availability record for this product");
		}
		if (MenuIntegrationConfiguration.NOT_INTEGRATED.equals(e.getCode())) {
			return problem(HttpStatus.SERVICE_UNAVAILABLE, MenuIntegrationConfiguration.NOT_INTEGRATED, false,
					"The Menu service is not integrated yet; the product's availability is unknown");
		}
		return retryLater(MENU_UNAVAILABLE, "The product's availability could not be read from the Menu service");
	}

	private static ResponseEntity<ProblemDetail> retryLater(String code, String detail) {
		ResponseEntity<ProblemDetail> unavailable = problem(HttpStatus.SERVICE_UNAVAILABLE, code, true, detail);
		return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).header(HttpHeaders.RETRY_AFTER, RETRY_AFTER_SECONDS)
				.body(unavailable.getBody());
	}

	private static ResponseEntity<ProblemDetail> problem(HttpStatus status, String code, boolean retryable, String detail) {
		ProblemDetail problem = ProblemDetail.forStatusAndDetail(status, detail);
		problem.setProperty(CODE, code);
		problem.setProperty(RETRYABLE, retryable);
		return ResponseEntity.status(status).body(problem);
	}

	/**
	 * Timed out waiting for the order's row lock. This request changed nothing, but that does not mean the command
	 * failed: another request (possibly the same command) may have succeeded. The same Idempotency-Key can be sent
	 * again safely, or the order reloaded.
	 */
	@ExceptionHandler(PessimisticLockingFailureException.class)
	ResponseEntity<ProblemDetail> orderBusy() {
		ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.SERVICE_UNAVAILABLE,
				"The order is busy; this request changed nothing, but another request may have. "
						+ "Retry with the same Idempotency-Key or reload the order");
		problem.setProperty(CODE, ORDER_BUSY);
		problem.setProperty(RETRYABLE, true);
		return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
				.header(HttpHeaders.RETRY_AFTER, RETRY_AFTER_SECONDS)
				.body(problem);
	}
}
