package com.restofy.waiter.infrastructure.security;

import java.time.Clock;

/**
 * Adapts the injected {@link Clock} to jjwt's {@code io.jsonwebtoken.Clock}, whose contract returns
 * {@link java.util.Date}. This is the only place that type appears; all time handling elsewhere uses {@code java.time}.
 */
@SuppressWarnings("java:S2143") // jjwt's clock contract is defined in terms of java.util.Date.
final class JwtClock implements io.jsonwebtoken.Clock {

    private final Clock clock;

    JwtClock(Clock clock) {
        this.clock = clock;
    }

    @Override
    public java.util.Date now() {
        return java.util.Date.from(clock.instant());
    }
}
