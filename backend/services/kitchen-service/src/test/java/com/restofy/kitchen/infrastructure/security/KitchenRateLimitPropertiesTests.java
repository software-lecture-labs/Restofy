package com.restofy.kitchen.infrastructure.security;

import org.junit.jupiter.api.Test;

import java.util.EnumMap;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class KitchenRateLimitPropertiesTests {

	@Test
	void configurableBudgetsRequireEveryOperationAndValidBounds() {
		var limits = limits();
		assertEquals(300, new KitchenRateLimitProperties(60, 1000, limits).limits()
				.get(KitchenRateLimitProperties.Operation.ORDER_LIST));
		assertThrows(IllegalArgumentException.class, () -> new KitchenRateLimitProperties(0, 1000, limits));
		assertThrows(IllegalArgumentException.class, () -> new KitchenRateLimitProperties(60, 0, limits));
		limits.remove(KitchenRateLimitProperties.Operation.CANCELLATION);
		assertThrows(IllegalArgumentException.class, () -> new KitchenRateLimitProperties(60, 1000, limits));
	}

	private static EnumMap<KitchenRateLimitProperties.Operation, Integer> limits() {
		var limits = new EnumMap<KitchenRateLimitProperties.Operation, Integer>(KitchenRateLimitProperties.Operation.class);
		for (var operation : KitchenRateLimitProperties.Operation.values()) {
			limits.put(operation, 300);
		}
		return limits;
	}
}
