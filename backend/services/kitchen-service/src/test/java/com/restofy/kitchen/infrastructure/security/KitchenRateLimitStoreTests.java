package com.restofy.kitchen.infrastructure.security;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.jdbc.autoconfigure.DataSourceProperties;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.ArrayList;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest
class KitchenRateLimitStoreTests {

	@Autowired
	private DataSourceProperties database;
	@Autowired
	private JdbcTemplate jdbc;

	@ParameterizedTest
	@ValueSource(strings = {"ORDER_LIST", "ORDER_EVENT"})
	void twoInstancesShareAnAtomicBudgetDuringConcurrentFirstHits(String operation) throws Exception {
		UUID restaurant = UUID.randomUUID();
		String key = key();
		try (var first = new KitchenRateLimitStore(database);
				var second = new KitchenRateLimitStore(database);
				var workers = Executors.newFixedThreadPool(12)) {
			var start = new CountDownLatch(1);
			var calls = new ArrayList<Callable<Long>>();
			for (int i = 0; i < 24; i++) {
				KitchenRateLimitStore store = i % 2 == 0 ? first : second;
				calls.add(() -> {
					assertTrue(start.await(10, TimeUnit.SECONDS));
					return store.hit(restaurant, operation, key, 5, 60, 100);
				});
			}
			var results = calls.stream().map(workers::submit).toList();
			start.countDown();
			int admitted = 0;
			for (var result : results) {
				long retry = result.get(30, TimeUnit.SECONDS);
				assertTrue(retry >= 0 && retry <= 60);
				if (retry == 0) {
					admitted++;
				}
			}
			assertEquals(5, admitted);
		} finally {
			jdbc.update("DELETE FROM kitchen_rate_limits WHERE restaurant_id = ?", restaurant);
		}
	}

	@Test
	void usersTenantsAndOperationsHaveSeparateBudgetsAndExpiredWindowReopens() {
		UUID tenant = UUID.randomUUID();
		UUID other = UUID.randomUUID();
		String first = key();
		String second = key();
		try (var store = new KitchenRateLimitStore(database)) {
			assertEquals(0, store.hit(tenant, "ORDER_LIST", first, 1, 60, 2));
			assertTrue(store.hit(tenant, "ORDER_LIST", first, 1, 60, 2) > 0);
			assertEquals(0, store.hit(tenant, "ORDER_LIST", second, 1, 60, 2));
			assertEquals(0, store.hit(other, "ORDER_LIST", first, 1, 60, 2));
			assertEquals(0, store.hit(tenant, "ORDER_DETAIL", first, 1, 60, 2));
			jdbc.update("UPDATE kitchen_rate_limits SET expires_at = now() - interval '1 second' "
					+ "WHERE restaurant_id = ? AND operation = 'ORDER_LIST' AND bucket_key = ?", tenant, first);
			assertEquals(0, store.hit(tenant, "ORDER_LIST", first, 1, 60, 2));
		} finally {
			jdbc.update("DELETE FROM kitchen_rate_limits WHERE restaurant_id IN (?, ?)", tenant, other);
		}
	}

	@Test
	void fullTenantCapacityDoesNotEvictActiveUsersOrBlockAnotherTenant() {
		UUID tenant = UUID.randomUUID();
		UUID other = UUID.randomUUID();
		String first = key();
		String second = key();
		try (var store = new KitchenRateLimitStore(database)) {
			assertEquals(0, store.hit(tenant, "ORDER_LIST", first, 2, 60, 1));
			assertTrue(store.hit(tenant, "ORDER_LIST", second, 2, 60, 1) > 0);
			assertEquals(0, store.hit(tenant, "ORDER_LIST", first, 2, 60, 1));
			assertTrue(store.hit(tenant, "ORDER_LIST", first, 2, 60, 1) > 0);
			assertEquals(0, store.hit(other, "ORDER_LIST", second, 2, 60, 1));
			jdbc.update("UPDATE kitchen_rate_limits SET expires_at = now() - interval '1 second' "
					+ "WHERE restaurant_id = ? AND operation = 'ORDER_LIST'", tenant);
			assertEquals(0, store.hit(tenant, "ORDER_LIST", second, 2, 60, 1));
		} finally {
			jdbc.update("DELETE FROM kitchen_rate_limits WHERE restaurant_id IN (?, ?)", tenant, other);
		}
	}

	@Test
	void retryAfterUsesTheActualRemainingWindow() {
		UUID tenant = UUID.randomUUID();
		String user = key();
		try (var store = new KitchenRateLimitStore(database)) {
			assertEquals(0, store.hit(tenant, "ORDER_LIST", user, 1, 60, 10));
			jdbc.update("UPDATE kitchen_rate_limits SET expires_at = now() + interval '10 seconds' "
					+ "WHERE restaurant_id = ? AND operation = 'ORDER_LIST' AND bucket_key = ?", tenant, user);
			long retry = store.hit(tenant, "ORDER_LIST", user, 1, 60, 10);
			assertTrue(retry >= 1 && retry <= 10);
		} finally {
			jdbc.update("DELETE FROM kitchen_rate_limits WHERE restaurant_id = ?", tenant);
		}
	}

	@Test
	void migrationRejectsMalformedBucketsAndNonpositiveCounters() {
		UUID tenant = UUID.randomUUID();
		String validKey = key();
		try {
			assertThrows(DataIntegrityViolationException.class, () -> jdbc.update("""
					INSERT INTO kitchen_rate_limits (restaurant_id, operation, bucket_key, attempts, expires_at)
					VALUES (?, 'ORDER_LIST', ?, 1, now() + interval '1 minute')
					""", tenant, "not-a-sha256-digest"));
			assertThrows(DataIntegrityViolationException.class, () -> jdbc.update("""
					INSERT INTO kitchen_rate_limits (restaurant_id, operation, bucket_key, attempts, expires_at)
					VALUES (?, 'ORDER_LIST', ?, 0, now() + interval '1 minute')
					""", tenant, validKey));
		} finally {
			jdbc.update("DELETE FROM kitchen_rate_limits WHERE restaurant_id = ?", tenant);
		}
	}

	private static String key() {
		return UUID.randomUUID().toString().replace("-", "").repeat(2);
	}
}
