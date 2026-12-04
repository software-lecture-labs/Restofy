package com.restofy.auth.infrastructure.security;

import java.time.Clock;
import java.time.Instant;
import java.util.function.Function;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.ClaimsMutator;

/**
 * The only place Auth touches {@link java.util.Date}. JJWT 0.13 takes and returns {@code Date} for
 * {@code iat}/{@code nbf}/{@code exp} and for its parser {@link io.jsonwebtoken.Clock}; every caller works with
 * {@link Instant} and the injected {@link Clock} instead. The conversions are exact to the millisecond and JJWT
 * writes whole seconds, so token lifetimes, clock behaviour and time checks are unchanged.
 */
// java.util.Date is written out in full (no import) so the S2143 suppression below covers every use of it.
@SuppressWarnings("java:S2143") // The library contract requires java.util.Date; it does not leak past this class.
public final class JjwtTime {
    private JjwtTime() {
    }

    /** Sets {@code iat} and {@code nbf} to {@code issuedAt}, and {@code exp} to {@code expiresAt}. */
    public static <T extends ClaimsMutator<T>> T validity(T builder, Instant issuedAt, Instant expiresAt) {
        return builder.issuedAt(java.util.Date.from(issuedAt)).notBefore(java.util.Date.from(issuedAt))
                .expiration(java.util.Date.from(expiresAt));
    }

    /** The parser clock, read from the injected clock on every check. */
    public static io.jsonwebtoken.Clock parserClock(Clock clock) {
        return () -> java.util.Date.from(clock.instant());
    }

    public static Instant issuedAt(Claims claims) {
        return instant(claims, Claims::getIssuedAt);
    }

    public static Instant notBefore(Claims claims) {
        return instant(claims, Claims::getNotBefore);
    }

    public static Instant expiration(Claims claims) {
        return instant(claims, Claims::getExpiration);
    }

    private static Instant instant(Claims claims, Function<Claims, java.util.Date> claim) {
        java.util.Date value = claim.apply(claims);
        return value == null ? null : value.toInstant();
    }
}
