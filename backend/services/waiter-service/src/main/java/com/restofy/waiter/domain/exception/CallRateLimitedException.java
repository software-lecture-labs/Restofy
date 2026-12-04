package com.restofy.waiter.domain.exception;

/**
 * A guest session raised more new calls than its limit allows (HTTP 429, {@code CALL_RATE_LIMITED}, ADR-WAITER-002).
 * Nothing was written; the guest can try again after {@link #retryAfterSeconds()}.
 */
public class CallRateLimitedException extends RateLimitedException {

    public CallRateLimitedException(long retryAfterSeconds) {
        super("CALL_RATE_LIMITED", "Too many calls were raised in a short time; try again later.", retryAfterSeconds);
    }
}
