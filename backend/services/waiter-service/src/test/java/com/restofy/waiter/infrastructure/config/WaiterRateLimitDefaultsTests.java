package com.restofy.waiter.infrastructure.config;

import com.restofy.waiter.infrastructure.config.WaiterRateLimitProperties.Operation;
import com.restofy.waiter.support.ApiTestBase;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * The shipped defaults of application.properties against the quotas Order gives the Waiter service. Whoever changes
 * one of the numbers must change the other side too: Order refusing Waiter turns every Waiter read into a 503.
 */
class WaiterRateLimitDefaultsTests extends ApiTestBase {

    // Order's restofy.order.rate-limit.limits.* (order-service application.properties).
    private static final int ORDER_WAITER_READ_PER_USER = 120;
    private static final int ORDER_WAITER_SERVE_PER_USER = 60;
    private static final int ORDER_WAITER_READ = 600;
    private static final int ORDER_WAITER_SERVE = 300;
    /** Order requests behind one new serve: the order and its cancellations are read again after the command. */
    private static final int ORDER_READS_AFTER_SERVE = 2;

    @Autowired
    private WaiterRateLimitProperties limits;

    @Test
    void aWaitersOrderRequestsFitOrdersPerUserQuotas() {
        assertTrue(limits.limit(Operation.WAITER_ORDER_READ)
                        + ORDER_READS_AFTER_SERVE * limits.limit(Operation.NEW_SERVE) <= ORDER_WAITER_READ_PER_USER,
                "Order reads of one waiter per window: " + limits);
        assertTrue(limits.limit(Operation.NEW_SERVE) <= ORDER_WAITER_SERVE_PER_USER);
    }

    @Test
    void aRestaurantsOrderRequestsFitOrdersPerRestaurantQuotas() {
        assertTrue(limits.limit(Operation.RESTAURANT_DOWNSTREAM_READ)
                        + ORDER_READS_AFTER_SERVE * limits.limit(Operation.RESTAURANT_NEW_SERVE) <= ORDER_WAITER_READ,
                "Order reads of one restaurant per window: " + limits);
        assertTrue(limits.limit(Operation.RESTAURANT_NEW_SERVE) <= ORDER_WAITER_SERVE);
    }

    @Test
    void theWaiterBudgetsNeverExceedTheRestaurantBudgetsTheyShare() {
        assertTrue(limits.limit(Operation.WAITER_ORDER_READ) <= limits.limit(Operation.RESTAURANT_DOWNSTREAM_READ));
        assertTrue(limits.limit(Operation.NEW_SERVE) <= limits.limit(Operation.RESTAURANT_NEW_SERVE));
    }
}
