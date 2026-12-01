package com.restofy.mail.infrastructure.security;

import java.time.Clock;
import java.time.Instant;
import java.util.function.Function;

import io.jsonwebtoken.Claims;

/**
 * The only place Mail touches {@link java.util.Date}. JJWT 0.13 returns {@code Date} for {@code iat}/{@code nbf}/
 * {@code exp} and its parser {@link io.jsonwebtoken.Clock} returns one; callers work with {@link Instant} and the
 * injected {@link Clock} instead. The conversions are exact, so clock behaviour and time checks are unchanged.
 */
// java.util.Date is written out in full (no import) so the S2143 suppression below covers every use of it.
@SuppressWarnings("java:S2143") // The library contract requires java.util.Date; it does not leak past this class.
final class JjwtTime {
    private JjwtTime() {
    }

    /** The parser clock, read from the injected clock on every check. */
    static io.jsonwebtoken.Clock parserClock(Clock clock) {
        return () -> java.util.Date.from(clock.instant());
    }

    static Instant issuedAt(Claims claims) {
        return instant(claims, Claims::getIssuedAt);
    }

    static Instant notBefore(Claims claims) {
        return instant(claims, Claims::getNotBefore);
    }

    static Instant expiration(Claims claims) {
        return instant(claims, Claims::getExpiration);
    }

    private static Instant instant(Claims claims, Function<Claims, java.util.Date> claim) {
        java.util.Date value = claim.apply(claims);
        return value == null ? null : value.toInstant();
    }
}
