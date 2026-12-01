package com.restofy.waiter.domain.exception;

/**
 * The request counters could not be read or written (HTTP 503). The request is refused rather than let through
 * uncounted: the limits fail closed. Nothing was done.
 */
public class RateLimitUnavailableException extends RuntimeException {

    public RateLimitUnavailableException(Throwable cause) {
        super("Request rate limits are currently unavailable; try again later.", cause);
    }
}
