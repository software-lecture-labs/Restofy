package com.restofy.kitchen.infrastructure.security;

import com.zaxxer.hikari.HikariDataSource;
import jakarta.annotation.PreDestroy;
import org.springframework.boot.jdbc.autoconfigure.DataSourceProperties;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.Objects;
import java.util.UUID;

/** Shared PostgreSQL counters, committed independently of the request's business transaction. */
@Component
class KitchenRateLimitStore implements AutoCloseable {

	private static final String HIT = """
			UPDATE kitchen_rate_limits SET
			    attempts = CASE WHEN expires_at <= statement_timestamp() THEN 1 ELSE LEAST(attempts + 1, ? + 1) END,
			    expires_at = CASE WHEN expires_at <= statement_timestamp()
			        THEN statement_timestamp() + make_interval(secs => ?) ELSE expires_at END
			WHERE restaurant_id = ? AND operation = ? AND bucket_key = ?
			RETURNING CASE WHEN attempts > ?
			    THEN GREATEST(1, CEIL(EXTRACT(EPOCH FROM expires_at - clock_timestamp())))::bigint ELSE 0::bigint END
			""";
	private static final String PURGE = """
			DELETE FROM kitchen_rate_limits WHERE (restaurant_id, operation, bucket_key) IN (
			    SELECT restaurant_id, operation, bucket_key FROM kitchen_rate_limits
			    WHERE expires_at <= statement_timestamp()
			    ORDER BY expires_at LIMIT 500 FOR UPDATE SKIP LOCKED
			)
			""";
	private static final String PURGE_TENANT_OPERATION = """
			DELETE FROM kitchen_rate_limits
			WHERE expires_at <= statement_timestamp() AND restaurant_id = ? AND operation = ?
			""";

	private final HikariDataSource pool;
	private final JdbcTemplate jdbc;
	private final TransactionTemplate transactions;

	KitchenRateLimitStore(DataSourceProperties database) {
		pool = database.initializeDataSourceBuilder().type(HikariDataSource.class).build();
		pool.setPoolName("kitchen-rate-limit");
		pool.setMaximumPoolSize(3);
		pool.setMinimumIdle(0);
		pool.setIdleTimeout(10_000);
		pool.setConnectionTimeout(1_000);
		jdbc = new JdbcTemplate(pool);
		jdbc.setQueryTimeout(2);
		transactions = new TransactionTemplate(new DataSourceTransactionManager(pool));
		transactions.setTimeout(3);
	}

	/** Zero admits; a positive number is the earliest retry in seconds. */
	long hit(UUID restaurantId, String operation, String bucketKey, int limit, int windowSeconds, int maxBuckets) {
		return Objects.requireNonNull(transactions.execute(status -> {
			Long retry = update(restaurantId, operation, bucketKey, limit, windowSeconds);
			if (retry != null) {
				return retry;
			}
			// Only first use of a bucket needs a lock. Existing rows are atomically updated under their row lock.
			jdbc.query("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", rs -> { },
					"kitchen:rate-limit:" + restaurantId + ":" + operation);
			retry = update(restaurantId, operation, bucketKey, limit, windowSeconds);
			if (retry != null) {
				return retry;
			}
			Integer count = jdbc.queryForObject("""
					SELECT count(*) FROM kitchen_rate_limits WHERE restaurant_id = ? AND operation = ?
					""", Integer.class, restaurantId, operation);
			if (count != null && count >= maxBuckets) {
				jdbc.update(PURGE_TENANT_OPERATION, restaurantId, operation);
				count = jdbc.queryForObject("""
						SELECT count(*) FROM kitchen_rate_limits WHERE restaurant_id = ? AND operation = ?
						""", Integer.class, restaurantId, operation);
			}
			if (count != null && count >= maxBuckets) {
				Long earliest = jdbc.queryForObject("""
						SELECT GREATEST(1, CEIL(EXTRACT(EPOCH FROM min(expires_at) - clock_timestamp())))::bigint
						FROM kitchen_rate_limits WHERE restaurant_id = ? AND operation = ?
						""", Long.class, restaurantId, operation);
				return earliest == null ? (long) windowSeconds : earliest;
			}
			jdbc.update("""
					INSERT INTO kitchen_rate_limits (restaurant_id, operation, bucket_key, attempts, expires_at)
					VALUES (?, ?, ?, 1, statement_timestamp() + make_interval(secs => ?))
					""", restaurantId, operation, bucketKey, windowSeconds);
			return 0L;
		}));
	}

	private Long update(UUID restaurantId, String operation, String bucketKey, int limit, int windowSeconds) {
		List<Long> results = jdbc.query(HIT, (rs, row) -> rs.getLong(1), limit, windowSeconds,
				restaurantId, operation, bucketKey, limit);
		return results.isEmpty() ? null : results.getFirst();
	}

	@Scheduled(fixedDelayString = "PT5M", initialDelayString = "PT5M")
	void purgeExpired() {
		jdbc.update(PURGE);
	}

	@Override
	@PreDestroy
	public void close() {
		pool.close();
	}
}
