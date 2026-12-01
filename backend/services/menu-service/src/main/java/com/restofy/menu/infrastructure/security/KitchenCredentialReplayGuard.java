package com.restofy.menu.infrastructure.security;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

/**
 * One-time use of a Kitchen command credential (PR #50 review). The {@code jti} of every credential that passed all other
 * checks is inserted into {@code kitchen_used_credentials} before the command runs. The insert is its own autocommit
 * statement, outside the command's transaction, so it stays recorded even when the command is then refused and rolled back:
 * the same signed request can never be used a second time, whatever its first outcome, on any Menu instance and after a
 * restart. A legitimate retry is a NEW request with a new credential (Kitchen signs every request) and is not affected.
 *
 * <p>Rows are kept until {@code exp + skew + margin} and then deleted in small batches by later requests. The margin covers
 * clocks that differ between Menu instances: a row is never removed while any instance could still accept its credential.
 */
@Component
class KitchenCredentialReplayGuard {

    /** Extra retention beyond the acceptance window, for clock differences between Menu instances. */
    static final Duration RETENTION_MARGIN = Duration.ofMinutes(5);
    private static final int CLEANUP_BATCH = 100;

    private final JdbcTemplate jdbc;
    private final Clock clock;

    @Autowired
    KitchenCredentialReplayGuard(JdbcTemplate jdbc) {
        this(jdbc, Clock.systemUTC());
    }

    KitchenCredentialReplayGuard(JdbcTemplate jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /**
     * Records the credential as used. True the first time, false when it was used before. A database failure propagates:
     * the caller must then refuse the request (fail-closed), never let it through unrecorded.
     *
     * @param acceptableUntil the last instant at which the credential can still be accepted ({@code exp + skew})
     */
    boolean firstUse(String keyId, UUID jti, Instant acceptableUntil) {
        jdbc.update("DELETE FROM kitchen_used_credentials WHERE ctid IN (SELECT ctid FROM kitchen_used_credentials "
                + "WHERE expires_at < ? LIMIT " + CLEANUP_BATCH + ")", Timestamp.from(clock.instant()));
        return jdbc.update("INSERT INTO kitchen_used_credentials (key_id, jti, expires_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
                keyId, jti, Timestamp.from(acceptableUntil.plus(RETENTION_MARGIN))) == 1;
    }
}
