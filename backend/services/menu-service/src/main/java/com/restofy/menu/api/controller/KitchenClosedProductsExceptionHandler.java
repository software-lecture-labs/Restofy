package com.restofy.menu.api.controller;

import com.restofy.menu.domain.exception.ForbiddenOperationException;
import com.restofy.menu.domain.exception.InvalidProductException;
import com.restofy.menu.domain.exception.UnauthenticatedException;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

/**
 * Machine codes for the Kitchen closed-products list, so that it answers like the command route (the global handler of the
 * staff API is untouched). A refused query carries {@code INVALID_QUERY} (a filter or paging value that is not acceptable,
 * including a page whose row offset is too large) or {@code CALLER_REFUSED}; anything else (5xx) has no code. Kitchen treats
 * every non-200 answer of this read as "Menu could not be asked", so these codes add information without changing that.
 * Texts are fixed; no request value is echoed.
 */
@RestControllerAdvice(assignableTypes = KitchenClosedProductsController.class)
@Order(Ordered.HIGHEST_PRECEDENCE)
class KitchenClosedProductsExceptionHandler {

    @ExceptionHandler(InvalidProductException.class)
    ProblemDetail invalid(InvalidProductException e) {
        return problem(HttpStatus.BAD_REQUEST, "Invalid request", e.getMessage(), "INVALID_QUERY");
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    ProblemDetail typeMismatch(MethodArgumentTypeMismatchException e) {
        return problem(HttpStatus.BAD_REQUEST, "Invalid request", "A request parameter has an invalid value.", "INVALID_QUERY");
    }

    @ExceptionHandler(UnauthenticatedException.class)
    ProblemDetail unauthenticated(UnauthenticatedException e) {
        return problem(HttpStatus.UNAUTHORIZED, "Unauthenticated", "The caller is not accepted.", "CALLER_REFUSED");
    }

    @ExceptionHandler(ForbiddenOperationException.class)
    ProblemDetail forbidden(ForbiddenOperationException e) {
        return problem(HttpStatus.FORBIDDEN, "Forbidden", "The caller is not accepted.", "CALLER_REFUSED");
    }

    private static ProblemDetail problem(HttpStatus status, String title, String detail, String code) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(status, detail);
        problem.setTitle(title);
        problem.setProperty("code", code);
        return problem;
    }
}
