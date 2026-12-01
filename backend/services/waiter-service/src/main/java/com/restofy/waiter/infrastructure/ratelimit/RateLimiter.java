package com.restofy.waiter.infrastructure.ratelimit;

import com.restofy.waiter.domain.exception.RateLimitUnavailableException;
import com.restofy.waiter.domain.exception.RateLimitedException;
import com.restofy.waiter.infrastructure.config.WaiterRateLimitProperties;
import com.restofy.waiter.infrastructure.config.WaiterRateLimitProperties.Operation;
import com.restofy.waiter.infrastructure.security.AuthenticatedGuest;
import com.restofy.waiter.infrastructure.security.AuthenticatedStaff;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Component;
import org.springframework.transaction.TransactionException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.UUID;

/**
 * The request budgets of the Waiter API. Scopes come only from verified identities (the staff session of Auth,
 * the guest session QR verified); no client address or header is used. A waiter's own budget is spent before the
 * restaurant's shared one, so one busy waiter is stopped before using up the allowance of the colleagues.
 *
 * <p>Refusal is {@link RateLimitedException} (429 with {@code Retry-After}); an unusable counter store is
 * {@link RateLimitUnavailableException} (503): the limits fail closed.
 */
@Component
public class RateLimiter {

    private final WaiterRateLimitProperties properties;
    private final RateLimitStore store;

    RateLimiter(WaiterRateLimitProperties properties, RateLimitStore store) {
        this.properties = properties;
        this.store = store;
    }

    /** Counts a request of the waiter in the operation's per-waiter budget. */
    public void perWaiter(Operation operation, AuthenticatedStaff staff) {
        hit(operation, staff.restaurantId(), "staff:" + staff.restaurantId() + ":" + staff.staffUserId());
    }

    /** Counts a request in the operation's budget shared by the whole restaurant. */
    public void perRestaurant(Operation operation, UUID restaurantId) {
        hit(operation, restaurantId, "restaurant:" + restaurantId);
    }

    /** Counts a request of the guest session. */
    public void perGuest(Operation operation, AuthenticatedGuest guest) {
        hit(operation, guest.restaurantId(), "guest:" + guest.restaurantId() + ":" + guest.guestSessionId());
    }

    /**
     * A list or detail read that reaches Order {@code orderRequests} times: each Order request is counted in the
     * waiter's Order budget, then in the restaurant's shared one, so neither can cost Order more than its quota.
     */
    public void downstreamRead(AuthenticatedStaff staff, int orderRequests) {
        for (int i = 0; i < orderRequests; i++) perWaiter(Operation.WAITER_ORDER_READ, staff);
        for (int i = 0; i < orderRequests; i++) perRestaurant(Operation.RESTAURANT_DOWNSTREAM_READ, staff.restaurantId());
    }

    /** A new serve command: the waiter's budget, then the restaurant's. A repeat of a known command is not counted. */
    public void newServe(AuthenticatedStaff staff) {
        perWaiter(Operation.NEW_SERVE, staff);
        perRestaurant(Operation.RESTAURANT_NEW_SERVE, staff.restaurantId());
    }

    /** A new close or cleaned command. A repeat of a known command is not counted. */
    public void newTableCommand(AuthenticatedStaff staff) {
        perWaiter(Operation.NEW_TABLE_COMMAND, staff);
    }

    /** Every bucket belongs to the verified restaurant of its scope; the bucket cap is counted per restaurant. */
    private void hit(Operation operation, UUID restaurantId, String scope) {
        long retryAfter;
        try {
            retryAfter = store.hit(operation.name(), digest("tenant:" + restaurantId), digest(scope),
                    properties.limit(operation), properties.windowSeconds(), properties.maxBucketsPerRestaurant());
        } catch (DataAccessException | TransactionException failure) {
            throw new RateLimitUnavailableException(failure);
        }
        if (retryAfter > 0) throw new RateLimitedException(retryAfter);
    }

    /** The stored bucket key: no raw restaurant, user or guest id is written to the counter table. */
    private static String digest(String scope) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(scope.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException("SHA-256 is required by every Java platform", impossible);
        }
    }
}
