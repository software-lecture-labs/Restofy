package com.restofy.waiter.infrastructure.ratelimit;

import com.restofy.waiter.domain.enums.StaffRole;
import com.restofy.waiter.domain.exception.RateLimitUnavailableException;
import com.restofy.waiter.domain.exception.RateLimitedException;
import com.restofy.waiter.infrastructure.config.WaiterRateLimitProperties;
import com.restofy.waiter.infrastructure.config.WaiterRateLimitProperties.Operation;
import com.restofy.waiter.infrastructure.security.AuthenticatedStaff;
import com.restofy.waiter.support.ApiTestBase;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.jdbc.autoconfigure.DataSourceProperties;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * The shared counters on a real PostgreSQL. Each {@link RateLimitStore} has its own connection pool, exactly like
 * two Waiter instances behind the Gateway, so two stores hitting one bucket at the same time stand for two
 * instances counting one waiter.
 */
class RateLimitStoreTests extends ApiTestBase {

    private static final int WINDOW = 60;
    private static final String TENANT = "c".repeat(64);
    private static final String OTHER_TENANT = "d".repeat(64);

    @Autowired
    private DataSourceProperties database;

    private final List<RateLimitStore> stores = new ArrayList<>();

    @AfterEach
    void closeStores() {
        stores.forEach(RateLimitStore::close);
    }

    private RateLimitStore instance() {
        RateLimitStore store = new RateLimitStore(database);
        stores.add(store);
        return store;
    }

    private static WaiterRateLimitProperties allLimits(int limit) {
        Map<Operation, Integer> limits = new EnumMap<>(Operation.class);
        Arrays.stream(Operation.values()).forEach(operation -> limits.put(operation, limit));
        return new WaiterRateLimitProperties(WINDOW, 100, limits);
    }

    @Test
    void twoInstancesHittingOneBucketAtTheSameTimeAdmitExactlyTheLimit() throws Exception {
        RateLimitStore first = instance();
        RateLimitStore second = instance();
        int limit = 10;
        List<Callable<Long>> hits = new ArrayList<>();
        for (int i = 0; i < 40; i++) {
            RateLimitStore store = i % 2 == 0 ? first : second;
            hits.add(() -> store.hit("LIST_READ", TENANT, "a".repeat(64), limit, WINDOW, 100));
        }

        List<Long> answers = race(hits);

        assertEquals(limit, answers.stream().filter(answer -> answer == 0).count(), "exactly the limit is admitted");
        assertTrue(answers.stream().filter(answer -> answer > 0).allMatch(answer -> answer <= WINDOW),
                "every refusal names a wait within the window: " + answers);
        assertEquals(limit + 1, jdbc.queryForObject("SELECT attempts FROM waiter_rate_limits", Integer.class),
                "refused hits are capped at limit + 1, they cannot extend the window");
    }

    @Test
    void manyNewScopesAtOnceOpenOneBucketEachEvenAcrossInstances() throws Exception {
        RateLimitStore first = instance();
        RateLimitStore second = instance();
        List<Callable<Long>> hits = new ArrayList<>();
        for (int i = 0; i < 20; i++) {
            RateLimitStore store = i % 2 == 0 ? first : second;
            String key = String.format("%064d", i % 5);
            hits.add(() -> store.hit("DETAIL_READ", TENANT, key, 100, WINDOW, 100));
        }

        assertTrue(race(hits).stream().allMatch(answer -> answer == 0));
        assertEquals(5, jdbc.queryForObject("SELECT count(*) FROM waiter_rate_limits", Integer.class));
        assertEquals(20, jdbc.queryForObject("SELECT sum(attempts) FROM waiter_rate_limits", Integer.class));
    }

    @Test
    void anElapsedWindowStartsAgainAndIsPurged() {
        RateLimitStore store = instance();
        String key = "b".repeat(64);
        assertEquals(0, store.hit("CALL_READ", TENANT, key, 1, WINDOW, 100));
        assertTrue(store.hit("CALL_READ", TENANT, key, 1, WINDOW, 100) > 0);

        jdbc.update("UPDATE waiter_rate_limits SET expires_at = now() - interval '1 second'");
        assertEquals(0, store.hit("CALL_READ", TENANT, key, 1, WINDOW, 100), "a new window admits again");

        jdbc.update("UPDATE waiter_rate_limits SET expires_at = now() - interval '1 second'");
        store.purgeExpired();
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM waiter_rate_limits", Integer.class));
    }

    @Test
    void theTableCannotGrowBeyondTheBucketCapOfARestaurant() {
        RateLimitStore store = instance();
        assertEquals(0, store.hit("CALL_READ", TENANT, "1".repeat(64), 5, WINDOW, 2));
        assertEquals(0, store.hit("CALL_READ", TENANT, "2".repeat(64), 5, WINDOW, 2));

        assertEquals(WINDOW, store.hit("CALL_READ", TENANT, "3".repeat(64), 5, WINDOW, 2),
                "a third scope of the same restaurant waits for the window");
        assertEquals(0, store.hit("LIST_READ", TENANT, "3".repeat(64), 5, WINDOW, 2), "the cap is per operation");
        assertEquals(0, store.hit("CALL_READ", TENANT, "1".repeat(64), 5, WINDOW, 2),
                "the restaurant's existing scopes keep working");
        assertEquals(3, jdbc.queryForObject("SELECT count(*) FROM waiter_rate_limits", Integer.class));
    }

    @Test
    void aRestaurantFillingItsCapNeverRefusesTheNewScopesOfAnotherRestaurant() {
        RateLimitStore store = instance();
        for (int i = 0; i < 3; i++) store.hit("GUEST_CALL_REQUEST", TENANT, String.format("%064d", i), 5, WINDOW, 3);
        assertEquals(WINDOW, store.hit("GUEST_CALL_REQUEST", TENANT, "9".repeat(64), 5, WINDOW, 3),
                "the flooding restaurant is full");

        assertEquals(0, store.hit("GUEST_CALL_REQUEST", OTHER_TENANT, "e".repeat(64), 5, WINDOW, 3),
                "another restaurant still opens a new scope");
    }

    @Test
    void theLimiterStoresTheRestaurantOfEachBucketOnlyAsAHash() {
        RateLimiter limiter = new RateLimiter(allLimits(5), instance());
        UUID other = UUID.randomUUID();
        limiter.perRestaurant(Operation.LIST_READ, RESTAURANT);
        limiter.perWaiter(Operation.LIST_READ, new AuthenticatedStaff(UUID.randomUUID(), RESTAURANT, StaffRole.WAITER));
        limiter.perRestaurant(Operation.LIST_READ, other);

        List<String> tenants = jdbc.queryForList(
                "SELECT DISTINCT tenant_key FROM waiter_rate_limits ORDER BY tenant_key", String.class);
        assertEquals(2, tenants.size(), "the waiter's bucket belongs to its restaurant: " + tenants);
        assertTrue(tenants.stream().allMatch(key -> key.matches("[0-9a-f]{64}")
                && !key.contains(RESTAURANT.toString()) && !key.contains(other.toString())));
    }

    @Test
    void theLimiterKeysBucketsByAHashAndRefusesWith429() {
        RateLimiter limiter = new RateLimiter(allLimits(1), instance());
        AuthenticatedStaff waiter = new AuthenticatedStaff(UUID.randomUUID(), RESTAURANT, StaffRole.WAITER);

        limiter.perWaiter(Operation.CALL_READ, waiter);
        RateLimitedException refused = assertThrows(RateLimitedException.class,
                () -> limiter.perWaiter(Operation.CALL_READ, waiter));

        assertEquals(RateLimitedException.RATE_LIMITED, refused.code());
        assertTrue(refused.retryAfterSeconds() >= 1 && refused.retryAfterSeconds() <= WINDOW);
        String key = jdbc.queryForObject("SELECT bucket_key FROM waiter_rate_limits", String.class);
        assertTrue(key.matches("[0-9a-f]{64}"));
        assertFalse(key.contains(waiter.staffUserId().toString()) || key.contains(RESTAURANT.toString()),
                "no raw identity is stored");
        // Another waiter of the same restaurant has an allowance of their own.
        limiter.perWaiter(Operation.CALL_READ, new AuthenticatedStaff(UUID.randomUUID(), RESTAURANT, StaffRole.WAITER));
    }

    @Test
    void aWaitersOrderBudgetCountsEachOrderRequestAndStopsBeforeTheRestaurantsOne() {
        RateLimiter limiter = new RateLimiter(allLimits(3), instance());
        AuthenticatedStaff waiter = new AuthenticatedStaff(UUID.randomUUID(), RESTAURANT, StaffRole.WAITER);

        limiter.downstreamRead(waiter, 2);
        assertThrows(RateLimitedException.class, () -> limiter.downstreamRead(waiter, 2),
                "2 + 2 Order requests exceed the waiter's 3");
        // A colleague has an own budget; the restaurant's shared one was spent only by admitted requests (2 of 3).
        limiter.downstreamRead(new AuthenticatedStaff(UUID.randomUUID(), RESTAURANT, StaffRole.WAITER), 1);
        AuthenticatedStaff another = new AuthenticatedStaff(UUID.randomUUID(), RESTAURANT, StaffRole.WAITER);
        assertThrows(RateLimitedException.class, () -> limiter.downstreamRead(another, 1));
    }

    @Test
    void anUnusableCounterStoreRefusesTheRequestInsteadOfLettingItThrough() {
        RateLimitStore broken = instance();
        broken.close();
        RateLimiter limiter = new RateLimiter(allLimits(100), broken);

        assertThrows(RateLimitUnavailableException.class, () -> limiter.perRestaurant(Operation.LIST_READ, RESTAURANT));
    }

    private static <T> List<T> race(List<Callable<T>> tasks) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(tasks.size());
        CountDownLatch ready = new CountDownLatch(tasks.size());
        CountDownLatch go = new CountDownLatch(1);
        List<Future<T>> futures = new ArrayList<>();
        for (Callable<T> task : tasks) {
            futures.add(pool.submit(() -> {
                ready.countDown();
                go.await();
                return task.call();
            }));
        }
        ready.await();
        go.countDown();
        List<T> answers = new ArrayList<>();
        for (Future<T> future : futures) answers.add(future.get());
        pool.shutdown();
        return answers;
    }
}
