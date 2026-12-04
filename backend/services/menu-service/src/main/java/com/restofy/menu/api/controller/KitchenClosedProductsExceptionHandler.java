package com.restofy.menu.api.controller;

import com.restofy.menu.domain.exception.ForbiddenOperationException;
import com.restofy.menu.domain.exception.InvalidProductException;
import com.restofy.menu.domain.exception.ProductAvailabilityMissingException;
import com.restofy.menu.domain.exception.ProductNotFoundException;
import com.restofy.menu.domain.exception.UnauthenticatedException;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

/**
 * Machine codes for the Kitchen closed-products list, so that it answers like the command route (the global handler of the
 * staff API is untouched). A refused query carries {@code INVALID_QUERY} (a filter or paging value that is not acceptable,
 * including a page whose row offset is too large) or {@code CALLER_REFUSED}; anything else (5xx) has no code. Kitchen treats
 * every non-200 answer of this read as "Menu could not be asked", so these codes add information without changing that.
 * Texts are fixed; no request value is echoed.
 *
 * <p>It also serves the one-product availability read (MENU-06) with the same codes, plus the two answers that read shares
 * with the command route: {@code 404 PRODUCT_NOT_FOUND} (unknown, or another restaurant's product) and
 * {@code 409 AVAILABILITY_MISSING}. The closed-products list never raises those, so its answers are unchanged.
 */
@RestControllerAdvice(assignableTypes = {KitchenClosedProductsController.class, KitchenProductAvailabilityController.class,
        KitchenCatalogController.class})
@Order(Ordered.HIGHEST_PRECEDENCE)
class KitchenClosedProductsExceptionHandler {

    private static final String INVALID_TITLE = "Invalid request";
    private static final String INVALID_QUERY = "INVALID_QUERY";

    @ExceptionHandler(InvalidProductException.class)
    ProblemDetail invalid(InvalidProductException e) {
        return problem(HttpStatus.BAD_REQUEST, INVALID_TITLE, e.getMessage(), INVALID_QUERY);
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    ProblemDetail typeMismatch(MethodArgumentTypeMismatchException e) {
        return problem(HttpStatus.BAD_REQUEST, INVALID_TITLE, "A request parameter has an invalid value.", INVALID_QUERY);
    }

    @ExceptionHandler(MissingServletRequestParameterException.class)
    ProblemDetail missingParameter(MissingServletRequestParameterException e) {
        return problem(HttpStatus.BAD_REQUEST, INVALID_TITLE, "A required request parameter is missing.", INVALID_QUERY);
    }

    @ExceptionHandler(ProductNotFoundException.class)
    ProblemDetail productNotFound(ProductNotFoundException e) {
        return problem(HttpStatus.NOT_FOUND, "Not found", e.getMessage(), "PRODUCT_NOT_FOUND");
    }

    @ExceptionHandler(ProductAvailabilityMissingException.class)
    ProblemDetail availabilityMissing(ProductAvailabilityMissingException e) {
        return problem(HttpStatus.CONFLICT, "Conflict", e.getMessage(), "AVAILABILITY_MISSING");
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
