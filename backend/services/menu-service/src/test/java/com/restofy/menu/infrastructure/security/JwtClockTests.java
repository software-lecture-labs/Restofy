package com.restofy.menu.infrastructure.security;

import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Date;

import static org.junit.jupiter.api.Assertions.*;

/** The jjwt time boundary: the injected java.time clock is the only time source, and claims come back as instants. */
class JwtClockTests {

    @Test
    void jjwtsClockReadsTheInjectedClock() {
        Instant fixed = Instant.parse("2026-12-01T10:15:30.123Z");
        assertEquals(fixed, JwtClock.of(Clock.fixed(fixed, ZoneOffset.UTC)).now().toInstant());
    }

    @Test
    void aClaimIsReadAsTheSameInstantAndAMissingOneStaysMissing() {
        Instant moment = Instant.parse("2026-12-01T10:15:30Z");
        assertEquals(moment, JwtClock.instant(Date.from(moment)));
        assertNull(JwtClock.instant(null));
    }
}
