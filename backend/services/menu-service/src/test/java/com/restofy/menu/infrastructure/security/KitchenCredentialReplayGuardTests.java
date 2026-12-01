package com.restofy.menu.infrastructure.security;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.junit.jupiter.api.Assertions.*;

/**
 * The durable one-time register on real PostgreSQL: shared by every Menu instance (several guards over one database), kept
 * across a restart (a new guard sees the old rows), atomic under concurrency, and cleaned up only after expiry.
 */
@SpringBootTest
class KitchenCredentialReplayGuardTests {

    @Autowired JdbcTemplate jdbc;

    @AfterEach
    void clean() {
        jdbc.update("DELETE FROM kitchen_used_credentials");
    }

    private KitchenCredentialReplayGuard instance(Instant now) {
        return new KitchenCredentialReplayGuard(jdbc, Clock.fixed(now, ZoneOffset.UTC));
    }

    @Test
    void aCredentialIsAcceptedOnceAcrossInstancesAndRestarts() {
        Instant now = Instant.now();
        UUID jti = UUID.randomUUID();
        assertTrue(instance(now).firstUse("kitchen-1", jti, now.plusSeconds(35)));
        // A second Menu instance, or the same one after a restart, has no memory of its own: the database decides.
        assertFalse(instance(now).firstUse("kitchen-1", jti, now.plusSeconds(35)));
        assertFalse(new KitchenCredentialReplayGuard(jdbc).firstUse("kitchen-1", jti, now.plusSeconds(35)));
        // The same jti under another key is a different credential.
        assertTrue(instance(now).firstUse("kitchen-2", jti, now.plusSeconds(35)));
    }

    @Test
    void concurrentUsesOfOneCredentialOnSeveralInstancesLetExactlyOneThrough() throws Exception {
        Instant now = Instant.now();
        UUID jti = UUID.randomUUID();
        int threads = 8;
        var start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        try {
            List<Future<Boolean>> results = new ArrayList<>();
            for (int i = 0; i < threads; i++) {
                KitchenCredentialReplayGuard guard = instance(now);
                results.add(pool.submit(() -> {
                    start.await();
                    return guard.firstUse("kitchen-1", jti, now.plusSeconds(35));
                }));
            }
            start.countDown();
            int accepted = 0;
            for (Future<Boolean> result : results) {
                accepted += result.get() ? 1 : 0;
            }
            assertEquals(1, accepted);
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void onlyExpiredRowsAreCleanedUp() {
        Instant now = Instant.now();
        jdbc.update("INSERT INTO kitchen_used_credentials (key_id, jti, expires_at) VALUES ('kitchen-1', ?, ?)", UUID.randomUUID(),
                Timestamp.from(now.minusSeconds(1)));
        UUID live = UUID.randomUUID();
        jdbc.update("INSERT INTO kitchen_used_credentials (key_id, jti, expires_at) VALUES ('kitchen-1', ?, ?)", live,
                Timestamp.from(now.plusSeconds(60)));

        assertTrue(instance(now).firstUse("kitchen-1", UUID.randomUUID(), now.plusSeconds(35)));

        assertEquals(2, jdbc.queryForObject("SELECT count(*) FROM kitchen_used_credentials", Integer.class), "expired one removed");
        assertFalse(instance(now).firstUse("kitchen-1", live, now.plusSeconds(35)), "an unexpired one is still remembered");
    }

    @Test
    void theStoredExpiryIncludesTheMargin() {
        Instant now = Instant.now();
        UUID jti = UUID.randomUUID();
        Instant acceptableUntil = now.plusSeconds(35);
        instance(now).firstUse("kitchen-1", jti, acceptableUntil);
        Instant stored = jdbc.queryForObject("SELECT expires_at FROM kitchen_used_credentials WHERE jti = ?", Timestamp.class, jti)
                .toInstant();
        assertEquals(acceptableUntil.plus(KitchenCredentialReplayGuard.RETENTION_MARGIN).getEpochSecond(), stored.getEpochSecond());
    }

    @Test
    void theDatabaseRefusesAnInvalidKeyId() {
        assertThrows(org.springframework.dao.DataIntegrityViolationException.class, () -> jdbc.update(
                "INSERT INTO kitchen_used_credentials (key_id, jti, expires_at) VALUES ('bad id', ?, now())", UUID.randomUUID()));
    }
}
