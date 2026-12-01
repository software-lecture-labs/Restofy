package com.restofy.waiter.infrastructure.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.EnumMap;
import java.util.Map;

/**
 * Request budgets of the Waiter API, one per risk profile, all counted in one shared fixed window. Plain
 * properties with defaults in application.properties, not environment variables: like the guest call limit
 * ({@link CallRateLimitProperties}) they are policy, not per-environment settings. Every operation must have a
 * limit, so a forgotten one fails the start instead of running unlimited.
 *
 * @param windowSeconds          length of the fixed window every budget is counted in
 * @param maxBucketsPerRestaurant live counters one restaurant may hold per operation; beyond it that restaurant's
 *                                new scopes wait for the window, other restaurants are not affected
 * @param limits                 requests allowed per scope and window, per operation
 */
@ConfigurationProperties("restofy.rate-limit")
public record WaiterRateLimitProperties(int windowSeconds, int maxBucketsPerRestaurant, Map<Operation, Integer> limits) {

    /** What is counted, and per which scope. */
    public enum Operation {
        /** Every guest call request (also repeats and returns of an active call), per guest session. */
        GUEST_CALL_REQUEST,
        /** Call list and call detail: local reads, per waiter. */
        CALL_READ,
        /** Claim and resolve, per waiter. */
        CALL_ACTION,
        /** Table list, order list, orders of a table: each reads QR and Order, per waiter. */
        LIST_READ,
        /** Table detail and order detail, per waiter. */
        DETAIL_READ,
        /**
         * The Order reads one waiter causes through list and detail reads, counted per Order request (an order
         * detail is two: the order and its cancellations). Together with the read after each new serve it stays
         * within Order's per-waiter read quota.
         */
        WAITER_ORDER_READ,
        /**
         * All list and detail reads of one restaurant together, counted per Order request like
         * {@link #WAITER_ORDER_READ}: what the restaurant may cost QR and Order.
         */
        RESTAURANT_DOWNSTREAM_READ,
        /** Status reads of close, cleaned and serve commands, per waiter: kept apart so they are never blocked by other reads. */
        COMMAND_STATUS,
        /** New close and cleaned commands, per waiter; a repeat of a known command is not counted. */
        NEW_TABLE_COMMAND,
        /** New serve commands, per waiter; a repeat of a known command is not counted. */
        NEW_SERVE,
        /** New serve commands of one restaurant together, below what Order allows the restaurant. */
        RESTAURANT_NEW_SERVE
    }

    public WaiterRateLimitProperties {
        if (windowSeconds < 1 || windowSeconds > 3600) {
            throw new IllegalArgumentException("restofy.rate-limit.window-seconds must be between 1 and 3600");
        }
        if (maxBucketsPerRestaurant < 1 || maxBucketsPerRestaurant > 50_000) {
            throw new IllegalArgumentException("restofy.rate-limit.max-buckets-per-restaurant must be between 1 and 50000");
        }
        if (limits == null || limits.size() != Operation.values().length) {
            throw new IllegalArgumentException("restofy.rate-limit.limits needs a value for every operation");
        }
        if (limits.values().stream().anyMatch(limit -> limit == null || limit < 1 || limit > 100_000)) {
            throw new IllegalArgumentException("restofy.rate-limit.limits must be between 1 and 100000");
        }
        limits = Map.copyOf(new EnumMap<>(limits));
    }

    public int limit(Operation operation) {
        return limits.get(operation);
    }
}
