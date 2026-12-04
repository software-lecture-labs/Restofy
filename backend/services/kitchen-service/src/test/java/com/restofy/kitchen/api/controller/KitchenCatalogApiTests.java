package com.restofy.kitchen.api.controller;

import com.restofy.kitchen.application.contract.MenuCatalogPage;
import com.restofy.kitchen.application.contract.MenuCatalogProduct;
import com.restofy.kitchen.application.port.MenuCatalogPort;
import com.restofy.kitchen.domain.enums.ProductAvailabilityStatus;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static com.restofy.kitchen.support.KitchenTestAuth.admin;
import static com.restofy.kitchen.support.KitchenTestAuth.kitchen;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Kitchen must derive the tenant from staff identity and fail closed when Menu cannot answer. */
@SpringBootTest
@AutoConfigureMockMvc
class KitchenCatalogApiTests {
	@Autowired private MockMvc mvc;
	@MockitoBean private MenuCatalogPort menu;
	private static final String PATH = "/api/v1/kitchen/products";

	@Test
	void readsOpenAndClosedProductsForTheAuthenticatedRestaurant() throws Exception {
		UUID restaurant = UUID.randomUUID();
		UUID product = UUID.randomUUID();
		MenuCatalogProduct item = new MenuCatalogProduct(product, "Ayran", ProductAvailabilityStatus.AVAILABLE,
				null, null, Instant.parse("2026-12-02T10:00:00Z"), 3, true);
		doReturn(MenuCatalogPort.Result.ok(new MenuCatalogPage(List.of(item), 1)))
				.when(menu).list(restaurant, "Ayr", ProductAvailabilityStatus.AVAILABLE, 0, 20);
		mvc.perform(get(PATH + "?name=Ayr&status=AVAILABLE").header("X-Restaurant-Id", UUID.randomUUID())
				.with(kitchen(restaurant))).andExpect(status().isOk())
				.andExpect(jsonPath("$.content[0].productId").value(product.toString()))
				.andExpect(jsonPath("$.content[0].productName").value("Ayran"))
				.andExpect(jsonPath("$.content[0].version").value(3));
		verify(menu).list(restaurant, "Ayr", ProductAvailabilityStatus.AVAILABLE, 0, 20);
	}

	@Test
	void rejectsInvalidQueriesBeforeCallingMenu() throws Exception {
		for (String query : List.of("?name=a", "?name=", "?status=OTHER", "?page=-1", "?size=101",
				"?page=2147483647&size=2")) {
			mvc.perform(get(PATH + query).with(admin(UUID.randomUUID())))
					.andExpect(result -> assertEquals(400, result.getResponse().getStatus(), query));
		}
		mvc.perform(get(PATH).param("name", " a ").with(admin(UUID.randomUUID()))).andExpect(status().isBadRequest());
		verifyNoInteractions(menu);
	}

	@Test
	void unavailableOrContradictoryMenuDataIsNeverAnEmptySuccess() throws Exception {
		doReturn(MenuCatalogPort.Result.unavailable("TIMEOUT")).when(menu).list(any(), any(), any(), eq(0), eq(20));
		mvc.perform(get(PATH).with(kitchen(UUID.randomUUID()))).andExpect(status().isServiceUnavailable())
				.andExpect(jsonPath("$.code").value("MENU_UNAVAILABLE"));
		MenuCatalogProduct invalid = new MenuCatalogProduct(UUID.randomUUID(), "Ayran", ProductAvailabilityStatus.AVAILABLE,
				null, null, Instant.parse("2026-12-02T10:00:00Z"), 1, true);
		doReturn(MenuCatalogPort.Result.ok(new MenuCatalogPage(List.of(invalid, invalid), 2)))
				.when(menu).list(any(), any(), any(), eq(0), eq(20));
		mvc.perform(get(PATH).with(kitchen(UUID.randomUUID()))).andExpect(status().isServiceUnavailable());
	}
}
