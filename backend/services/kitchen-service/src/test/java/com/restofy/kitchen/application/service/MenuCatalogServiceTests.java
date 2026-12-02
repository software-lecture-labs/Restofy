package com.restofy.kitchen.application.service;

import com.restofy.kitchen.application.contract.MenuCatalogPage;
import com.restofy.kitchen.application.contract.MenuCatalogProduct;
import com.restofy.kitchen.application.port.MenuCatalogPort;
import com.restofy.kitchen.domain.enums.ProductAvailabilityStatus;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

import java.time.Instant;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class MenuCatalogServiceTests {
	private static final UUID PRODUCT_ID = UUID.randomUUID();
	private static final Instant CHANGED_AT = Instant.parse("2026-12-02T10:00:00Z");
	private static final ProductAvailabilityStatus AVAILABLE = ProductAvailabilityStatus.AVAILABLE;
	private static final MenuCatalogProduct PRODUCT = product(PRODUCT_ID, "Ayran", AVAILABLE, CHANGED_AT, 0);

	@ParameterizedTest(name = "{0}")
	@MethodSource("contradictoryPages")
	void rejectsContradictoryMenuData(String scenario, MenuCatalogPage page) {
		var service = new MenuCatalogService((restaurant, name, status, pageNumber, size) -> MenuCatalogPort.Result.ok(page));
		var restaurantId = UUID.randomUUID();
		var failure = assertThrows(ProductAvailabilityException.class,
				() -> service.list(restaurantId, null, AVAILABLE, 0, 2), scenario);
		assertEquals(ProductAvailabilityService.INCONSISTENT_RESPONSE, failure.getCode());
	}

	static Stream<Arguments> contradictoryPages() {
		return Stream.of(
				Arguments.of("missing item list", new MenuCatalogPage(null, 0)),
				Arguments.of("oversized page", new MenuCatalogPage(List.of(PRODUCT, PRODUCT, PRODUCT), 3)),
				Arguments.of("negative total", new MenuCatalogPage(List.of(), -1)),
				Arguments.of("total smaller than page", new MenuCatalogPage(List.of(PRODUCT), 0)),
				invalid("null item", null),
				invalid("missing product id", product(null, "Ayran", AVAILABLE, CHANGED_AT, 0)),
				invalid("missing name", product(PRODUCT_ID, null, AVAILABLE, CHANGED_AT, 0)),
				invalid("blank name", product(PRODUCT_ID, " ", AVAILABLE, CHANGED_AT, 0)),
				invalid("missing status", product(PRODUCT_ID, "Ayran", null, CHANGED_AT, 0)),
				invalid("missing timestamp", product(PRODUCT_ID, "Ayran", AVAILABLE, null, 0)),
				invalid("negative version", product(PRODUCT_ID, "Ayran", AVAILABLE, CHANGED_AT, -1)),
				invalid("status outside filter", product(PRODUCT_ID, "Ayran", ProductAvailabilityStatus.OUT_OF_STOCK, CHANGED_AT, 0)),
				Arguments.of("duplicate product", new MenuCatalogPage(List.of(PRODUCT, PRODUCT), 2)));
	}

	private static Arguments invalid(String scenario, MenuCatalogProduct product) {
		return Arguments.of(scenario, new MenuCatalogPage(Collections.singletonList(product), 1));
	}

	private static MenuCatalogProduct product(UUID id, String name, ProductAvailabilityStatus status, Instant changedAt,
			long version) {
		return new MenuCatalogProduct(id, name, status, null, null, changedAt, version, true);
	}
}
