package com.restofy.waiter.infrastructure.ratelimit;

import com.zaxxer.hikari.HikariDataSource;
import jakarta.annotation.PreDestroy;
import org.springframework.boot.jdbc.autoconfigure.DataSourceProperties;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;

/**
 * Fixed-window counters in Waiter's own database (V106), shared by every instance. A counter row is locked by
 * its update, so concurrent hits of one bucket are counted exactly, also across instances. The store has its own
 * small connection pool: rate-limit traffic can never take the connections that commands and reconciliation
 * need, and a flood of refused requests cannot starve them.
 */
@Component
class RateLimitStore implements AutoCloseable {

    private static final String HIT = """
            UPDATE waiter_rate_limits SET
                attempts = CASE WHEN expires_at <= statement_timestamp() THEN 1 ELSE LEAST(attempts + 1, ? + 1) END,
                expires_at = CASE WHEN expires_at <= statement_timestamp()
                    THEN statement_timestamp() + make_interval(secs => ?) ELSE expires_at END
            WHERE operation = ? AND bucket_key = ?
            RETURNING CASE WHEN attempts > ?
                THEN GREATEST(1, CEIL(EXTRACT(EPOCH FROM expires_at - clock_timestamp())))::bigint ELSE 0::bigint END
            """;
    private static final String INSERT = """
            INSERT INTO waiter_rate_limits (operation, bucket_key, attempts, expires_at)
            VALUES (?, ?, 1, statement_timestamp() + make_interval(secs => ?))
            """;
    private static final String COUNT = "SELECT count(*) FROM waiter_rate_limits WHERE operation = ?";
    private static final String CLEAR_EXPIRED = """
            DELETE FROM waiter_rate_limits WHERE (operation, bucket_key) IN (
                SELECT operation, bucket_key FROM waiter_rate_limits
                WHERE expires_at <= statement_timestamp()
                %s
                ORDER BY expires_at
                LIMIT 500
                FOR UPDATE SKIP LOCKED
            )
            """;

    private final HikariDataSource pool;
    private final JdbcTemplate jdbc;
    private final TransactionTemplate transactions;

    RateLimitStore(DataSourceProperties database) {
        pool = database.initializeDataSourceBuilder().type(HikariDataSource.class).build();
        pool.setPoolName("waiter-rate-limit");
        pool.setMaximumPoolSize(3);
        pool.setMinimumIdle(0);
        pool.setIdleTimeout(10_000);
        pool.setConnectionTimeout(1_000);
        jdbc = new JdbcTemplate(pool);
        jdbc.setQueryTimeout(2);
        transactions = new TransactionTemplate(new DataSourceTransactionManager(pool));
        transactions.setTimeout(3);
    }

    /**
     * Counts one request of the bucket. Zero means admitted; a positive result is the number of seconds until the
     * bucket's window ends. A refused request is counted too (capped at limit + 1), so it cannot extend the window.
     */
    long hit(String operation, String key, int limit, int windowSeconds, int maxBuckets) {
        Long result = transactions.execute(status -> {
            Long retryAfter = update(operation, key, limit, windowSeconds);
            if (retryAfter != null) return retryAfter;
            // Only the creation of a bucket is serialized, per operation; existing buckets use their row lock.
            jdbc.query("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", rs -> { },
                    "waiter:rate-limit:" + operation);
            retryAfter = update(operation, key, limit, windowSeconds);
            if (retryAfter != null) return retryAfter;
            if (count(operation) >= maxBuckets) {
                jdbc.update(CLEAR_EXPIRED.formatted("AND operation = ?"), operation);
                // Too many live scopes at once: a new scope waits for the window instead of growing the table.
                if (count(operation) >= maxBuckets) return (long) windowSeconds;
            }
            jdbc.update(INSERT, operation, key, windowSeconds);
            return 0L;
        });
        return result == null ? 0L : result;
    }

    private Long update(String operation, String key, int limit, int windowSeconds) {
        List<Long> result = jdbc.query(HIT, (row, index) -> row.getLong(1), limit, windowSeconds, operation, key, limit);
        return result.isEmpty() ? null : result.getFirst();
    }

    private int count(String operation) {
        Integer count = jdbc.queryForObject(COUNT, Integer.class, operation);
        return count == null ? 0 : count;
    }

    @Scheduled(fixedDelayString = "PT5M", initialDelayString = "PT5M")
    void purgeExpired() {
        jdbc.update(CLEAR_EXPIRED.formatted(""));
    }

    @Override
    @PreDestroy
    public void close() {
        pool.close();
    }
}
