package com.restofy.menu.infrastructure.security;

import java.time.Clock;
import java.time.Instant;

/**
 * The jjwt library boundary for time. jjwt's clock contract and its standard time claims use {@code java.util.Date}; Menu
 * itself works with {@code java.time} only: the time comes from the injected {@link Clock} and every claim is read as an
 * {@link Instant}. These two conversions are all this class does, so the suppressed "use java.time" rule (java:S2143) covers
 * nothing else (same boundary as Kitchen's {@code JwtClock} and QR's {@code JwtDates}).
 */
@SuppressWarnings("java:S2143")
final class JwtClock {

    private JwtClock() {
    }

    /** jjwt's clock, reading the time from the injected java.time clock (so tests and production share one time source). */
    static io.jsonwebtoken.Clock of(Clock clock) {
        return () -> java.util.Date.from(clock.instant());
    }

    /** A standard time claim as an instant; {@code null} stays {@code null} (a missing claim is checked by the caller). */
    static Instant instant(java.util.Date date) {
        return date == null ? null : date.toInstant();
    }
}
