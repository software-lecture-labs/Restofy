package com.restofy.waiter.domain.exception;

/** Why a downstream service could not provide an answer. Each value maps to its own API error. */
public enum DependencyFailure {
    /** Connection refused, reset, or the service answered with 5xx. */
    UNAVAILABLE,
    /** Connect or read timeout. */
    TIMEOUT,
    /** The service rejected Waiter itself (401/403): missing service identity, not a user problem. */
    REJECTED,
    /**
     * The service refused the request with 429: it was not processed and may be sent again after the service's
     * Retry-After. Not Waiter's own limit, so the caller gets 503, not 429.
     */
    RATE_LIMITED,
    /** Unexpected status, malformed or contract-violating body, or data of another tenant. */
    BAD_RESPONSE
}
