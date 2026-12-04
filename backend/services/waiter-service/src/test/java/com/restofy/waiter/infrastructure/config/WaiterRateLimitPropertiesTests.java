package com.restofy.waiter.infrastructure.config;

import com.restofy.waiter.infrastructure.config.WaiterRateLimitProperties.Operation;
import org.junit.jupiter.api.Test;

import java.util.EnumMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class WaiterRateLimitPropertiesTests {

    private static Map<Operation, Integer> every(int limit) {
        Map<Operation, Integer> limits = new EnumMap<>(Operation.class);
        for (Operation operation : Operation.values()) limits.put(operation, limit);
        return limits;
    }

    @Test
    void everyOperationHasItsLimit() {
        Map<Operation, Integer> limits = every(10);
        limits.put(Operation.NEW_SERVE, 3);
        WaiterRateLimitProperties properties = new WaiterRateLimitProperties(60, 100, limits);

        assertEquals(3, properties.limit(Operation.NEW_SERVE));
        assertEquals(10, properties.limit(Operation.COMMAND_STATUS));
    }

    @Test
    void aForgottenOperationStopsTheStartInsteadOfRunningUnlimited() {
        Map<Operation, Integer> limits = every(10);
        limits.remove(Operation.COMMAND_STATUS);
        assertThrows(IllegalArgumentException.class, () -> new WaiterRateLimitProperties(60, 100, limits));
        assertThrows(IllegalArgumentException.class, () -> new WaiterRateLimitProperties(60, 100, null));
    }

    @Test
    void limitsWindowsAndBucketCapsOutsideTheirRangeAreRefused() {
        var limitsOk = every(10);
        var limitsZero = every(0);
        var limitsHuge = every(100_001);
        assertThrows(IllegalArgumentException.class, () -> new WaiterRateLimitProperties(0, 100, limitsOk));
        assertThrows(IllegalArgumentException.class, () -> new WaiterRateLimitProperties(3601, 100, limitsOk));
        assertThrows(IllegalArgumentException.class, () -> new WaiterRateLimitProperties(60, 0, limitsOk));
        assertThrows(IllegalArgumentException.class, () -> new WaiterRateLimitProperties(60, 50_001, limitsOk));
        assertThrows(IllegalArgumentException.class, () -> new WaiterRateLimitProperties(60, 100, limitsZero));
        assertThrows(IllegalArgumentException.class, () -> new WaiterRateLimitProperties(60, 100, limitsHuge));
    }
}
