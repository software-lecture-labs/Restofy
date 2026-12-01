package com.restofy.menu.support;

import java.time.Duration;
import java.util.concurrent.locks.LockSupport;
import java.util.function.BooleanSupplier;

/**
 * Condition-based waiting for tests that depend on a real clock (a fixed rate-limit window rolling over). It polls a condition
 * until it holds or a deadline passes, instead of sleeping for a guessed time: it returns as soon as the condition is true and
 * fails with a clear message otherwise.
 */
public final class TestWaits {

    private static final Duration POLL = Duration.ofMillis(100);

    private TestWaits() { }

    public static void until(String what, Duration timeout, BooleanSupplier condition) {
        long deadline = System.nanoTime() + timeout.toNanos();
        while (!condition.getAsBoolean()) {
            if (System.nanoTime() >= deadline) {
                throw new AssertionError("Timed out after " + timeout + " waiting for: " + what);
            }
            LockSupport.parkNanos(POLL.toNanos());
        }
    }
}
