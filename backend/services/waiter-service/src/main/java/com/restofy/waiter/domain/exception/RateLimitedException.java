package com.restofy.waiter.domain.exception;

/**
 * The caller spent a request budget (HTTP 429 with {@code Retry-After}). Nothing was done; the same request may
 * be sent again after {@link #retryAfterSeconds()}. The code names the budget for the client, never the scope.
 */
public class RateLimitedException extends RuntimeException {

    /** The code of every request budget of the Waiter API other than the guest call limit of ADR-WAITER-002. */
    public static final String RATE_LIMITED = "RATE_LIMITED";

    private final String code;
    private final long retryAfterSeconds;

    public RateLimitedException(long retryAfterSeconds) {
        this(RATE_LIMITED, "Too many requests in a short time; try again later.", retryAfterSeconds);
    }

    protected RateLimitedException(String code, String message, long retryAfterSeconds) {
        super(message);
        this.code = code;
        this.retryAfterSeconds = Math.max(1, retryAfterSeconds);
    }

    public String code() {
        return code;
    }

    public long retryAfterSeconds() {
        return retryAfterSeconds;
    }
}
