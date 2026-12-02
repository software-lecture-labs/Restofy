package com.restofy.kitchen.infrastructure.security;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.Map;

/** Per verified staff member and restaurant. Values are intentionally separate for polling and commands. */
@ConfigurationProperties("restofy.kitchen.rate-limit")
record KitchenRateLimitProperties(int windowSeconds, int maxBucketsPerRestaurant, Map<Operation, Integer> limits) {

	enum Operation {
		ORDER_LIST, ORDER_DETAIL, HISTORY_READ, PREPARATION, CANCELLATION,
		PRODUCT_CHANGE, PRODUCT_READ, ORDER_EVENT
	}

	KitchenRateLimitProperties {
		if (windowSeconds < 1 || windowSeconds > 3600 || maxBucketsPerRestaurant < 1
				|| maxBucketsPerRestaurant > 50_000 || limits == null
				|| limits.size() != Operation.values().length
				|| limits.values().stream().anyMatch(limit -> limit == null || limit < 1 || limit > 100_000)) {
			throw new IllegalArgumentException("Invalid restofy.kitchen.rate-limit configuration");
		}
		limits = Map.copyOf(limits);
	}
}
