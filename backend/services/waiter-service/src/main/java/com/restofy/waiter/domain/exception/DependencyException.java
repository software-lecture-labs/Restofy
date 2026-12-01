package com.restofy.waiter.domain.exception;

/**
 * A dependency (qr, order) failed. A failure is never turned into an empty result: callers see an error
 * instead of an "empty table" or "no orders". The message must stay free of hosts, URLs and bodies.
 */
public class DependencyException extends RuntimeException {

    private final String dependency;
    private final DependencyFailure failure;
    private final long retryAfterSeconds;

    public DependencyException(String dependency, DependencyFailure failure, String message, Throwable cause,
                               long retryAfterSeconds) {
        super(message, cause);
        this.dependency = dependency;
        this.failure = failure;
        this.retryAfterSeconds = retryAfterSeconds;
    }

    public DependencyException(String dependency, DependencyFailure failure, String message, Throwable cause) {
        this(dependency, failure, message, cause, 0);
    }

    public DependencyException(String dependency, DependencyFailure failure, String message) {
        this(dependency, failure, message, null);
    }

    public String dependency() {
        return dependency;
    }

    public DependencyFailure failure() {
        return failure;
    }

    /** For {@link DependencyFailure#RATE_LIMITED}: seconds the dependency asked to wait; otherwise 0. */
    public long retryAfterSeconds() {
        return retryAfterSeconds;
    }
}
