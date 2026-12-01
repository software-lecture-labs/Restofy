package com.restofy.menu.api.controller;

import com.restofy.menu.domain.exception.CommandIdConflictException;
import com.restofy.menu.domain.exception.ForbiddenOperationException;
import com.restofy.menu.domain.exception.InvalidProductException;
import com.restofy.menu.domain.exception.ProductAvailabilityMissingException;
import com.restofy.menu.domain.exception.ProductAvailabilityVersionConflictException;
import com.restofy.menu.domain.exception.ProductNotFoundException;
import com.restofy.menu.domain.exception.UnauthenticatedException;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import tools.jackson.core.exc.InputCoercionException;
import tools.jackson.databind.DatabindException;

/**
 * The error contract of the Kitchen availability command, for that controller only (the global handler of the staff API is
 * untouched). Every <b>definitive</b> answer about a command carries a machine {@code code}; Kitchen decides what to do
 * from the code, never from the text:
 *
 * <pre>
 * 400 INVALID_COMMAND       the command is well-formed JSON but not acceptable (missing/invalid value, no reason to close)
 * 401/403 CALLER_REFUSED    (sent by the signature filter) the service is not accepted for this request
 * 404 PRODUCT_NOT_FOUND     no such product in the caller's restaurant (another restaurant's product looks the same)
 * 409 COMMAND_CONFLICT      the commandId was used before with different content
 * 409 VERSION_CONFLICT      expectedVersion differs from the current availability version
 * 409 AVAILABILITY_MISSING  the product has no availability record
 * </pre>
 *
 * Anything else is NOT a definitive rejection and has no such code: a body that is not JSON ({@code 400 MALFORMED_REQUEST},
 * a transport problem), {@code 413} and {@code 415} (sent before the command is read), {@code 5xx} (the outcome is unknown:
 * resend the SAME {@code commandId}). Texts are fixed; no request value is echoed.
 */
@RestControllerAdvice(assignableTypes = KitchenAvailabilityController.class)
@Order(Ordered.HIGHEST_PRECEDENCE)
class KitchenCommandExceptionHandler {

    private static final String CONFLICT_TITLE = "Conflict";
    private static final String INVALID_TITLE = "Invalid request";

    @ExceptionHandler(UnauthenticatedException.class)
    ProblemDetail unauthenticated(UnauthenticatedException e) {
        return problem(HttpStatus.UNAUTHORIZED, "Unauthenticated", "The caller is not accepted.", "CALLER_REFUSED");
    }

    @ExceptionHandler(ForbiddenOperationException.class)
    ProblemDetail forbidden(ForbiddenOperationException e) {
        return problem(HttpStatus.FORBIDDEN, "Forbidden", "The caller is not accepted.", "CALLER_REFUSED");
    }

    @ExceptionHandler(ProductNotFoundException.class)
    ProblemDetail productNotFound(ProductNotFoundException e) {
        return problem(HttpStatus.NOT_FOUND, "Not found", e.getMessage(), "PRODUCT_NOT_FOUND");
    }

    @ExceptionHandler(CommandIdConflictException.class)
    ProblemDetail commandConflict(CommandIdConflictException e) {
        return problem(HttpStatus.CONFLICT, CONFLICT_TITLE, e.getMessage(), "COMMAND_CONFLICT");
    }

    @ExceptionHandler(ProductAvailabilityVersionConflictException.class)
    ProblemDetail versionConflict(ProductAvailabilityVersionConflictException e) {
        return problem(HttpStatus.CONFLICT, CONFLICT_TITLE, e.getMessage(), "VERSION_CONFLICT");
    }

    @ExceptionHandler(ProductAvailabilityMissingException.class)
    ProblemDetail availabilityMissing(ProductAvailabilityMissingException e) {
        return problem(HttpStatus.CONFLICT, CONFLICT_TITLE, e.getMessage(), "AVAILABILITY_MISSING");
    }

    @ExceptionHandler(InvalidProductException.class)
    ProblemDetail invalid(InvalidProductException e) {
        return problem(HttpStatus.BAD_REQUEST, INVALID_TITLE, e.getMessage(), "INVALID_COMMAND");
    }

    /**
     * Valid JSON with a value of the wrong kind (not a UUID, an unknown status, a non-numeric version) or a number outside
     * its type's range ({@code expectedVersion: 99999999999999999999} or {@code 1e30}) is a definitive {@code INVALID_COMMAND}:
     * sending it again can never succeed. A body that is not JSON at all, or is missing, is only a malformed transport and
     * is not. Jackson reports a range error as {@link InputCoercionException}, a stream-level exception like a syntax error,
     * so the cause chain is checked for it explicitly.
     */
    @ExceptionHandler(HttpMessageNotReadableException.class)
    ProblemDetail unreadable(HttpMessageNotReadableException e) {
        if (isInvalidValue(e)) {
            return problem(HttpStatus.BAD_REQUEST, INVALID_TITLE, "The command has an invalid value.", "INVALID_COMMAND");
        }
        return problem(HttpStatus.BAD_REQUEST, INVALID_TITLE, "The request body is not readable JSON.", "MALFORMED_REQUEST");
    }

    private static boolean isInvalidValue(Throwable failure) {
        for (Throwable t = failure.getCause(); t != null; t = t.getCause() == t ? null : t.getCause()) {
            if (t instanceof DatabindException || t instanceof InputCoercionException) {
                return true;
            }
        }
        return false;
    }

    private static ProblemDetail problem(HttpStatus status, String title, String detail, String code) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(status, detail);
        problem.setTitle(title);
        problem.setProperty("code", code);
        return problem;
    }
}
