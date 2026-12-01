package com.restofy.kitchen.api.controller;

import com.restofy.kitchen.application.contract.MenuProductAvailability;
import com.restofy.kitchen.application.port.MenuAvailabilityPort;
import com.restofy.kitchen.application.port.MenuProductAvailabilityPort;
import com.restofy.kitchen.domain.enums.ProductAvailabilityStatus;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import java.util.UUID;

import static com.restofy.kitchen.support.KitchenTestAuth.admin;
import static com.restofy.kitchen.support.KitchenTestAuth.kitchen;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * MENU-06 on the staff API: {@code GET /api/v1/kitchen/products/{productId}/availability} reads one product's current
 * status and version from the Menu port (a programmable stand-in here) for the restaurant of the verified principal.
 * Nothing is stored; a failed or unreliable answer is never an assumed state.
 */
@SpringBootTest
@AutoConfigureMockMvc
class KitchenCurrentProductAvailabilityApiTests {

	@Autowired
	private MockMvc mvc;
	@Autowired
	private JdbcTemplate jdbc;
	@MockitoBean
	private MenuProductAvailabilityPort menu;
	@MockitoBean
	private MenuAvailabilityPort commands;

	private ResultActions read(UUID restaurant, UUID product) throws Exception {
		return mvc.perform(get("/api/v1/kitchen/products/" + product + "/availability").with(kitchen(restaurant)));
	}

	private void menuAnswers(MenuProductAvailabilityPort.Result result) {
		doReturn(result).when(menu).read(any(), any());
	}

	@Test
	void anOpenProductIsReadWithItsVersionForThePrincipalsRestaurantOnly() throws Exception {
		UUID restaurant = UUID.randomUUID();
		UUID product = UUID.randomUUID();
		menuAnswers(MenuProductAvailabilityPort.Result.found(new MenuProductAvailability(product, ProductAvailabilityStatus.AVAILABLE, 4)));
		int rowsBefore = jdbc.queryForObject("SELECT count(*) FROM product_availability_commands", Integer.class);

		mvc.perform(get("/api/v1/kitchen/products/" + product + "/availability?restaurantId=" + UUID.randomUUID())
						.header("X-Restaurant-Id", UUID.randomUUID().toString()).with(kitchen(restaurant)))
				.andExpect(status().isOk()).andExpect(jsonPath("$.productId").value(product.toString()))
				.andExpect(jsonPath("$.status").value("AVAILABLE")).andExpect(jsonPath("$.version").value(4))
				.andExpect(jsonPath("$.length()").value(3));

		verify(menu).read(restaurant, product);
		verifyNoInteractions(commands);
		assertEquals(rowsBefore, jdbc.queryForObject("SELECT count(*) FROM product_availability_commands", Integer.class));
	}

	@Test
	void kitchenAndAdminMayReadAnonymousMayNot() throws Exception {
		UUID restaurant = UUID.randomUUID();
		UUID product = UUID.randomUUID();
		menuAnswers(MenuProductAvailabilityPort.Result.found(
				new MenuProductAvailability(product, ProductAvailabilityStatus.TEMPORARILY_CLOSED, 2)));
		String path = "/api/v1/kitchen/products/" + product + "/availability";

		mvc.perform(get(path).with(admin(restaurant))).andExpect(status().isOk()).andExpect(jsonPath("$.version").value(2));
		mvc.perform(get(path)).andExpect(status().isUnauthorized());
	}

	@Test
	void menusDefinitiveAnswersAreNotFoundAndMissingRecord() throws Exception {
		UUID restaurant = UUID.randomUUID();
		menuAnswers(MenuProductAvailabilityPort.Result.refused(MenuProductAvailabilityPort.Kind.PRODUCT_NOT_FOUND));
		read(restaurant, UUID.randomUUID()).andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("PRODUCT_NOT_FOUND"))
				.andExpect(jsonPath("$.retryable").value(false));

		menuAnswers(MenuProductAvailabilityPort.Result.refused(MenuProductAvailabilityPort.Kind.AVAILABILITY_MISSING));
		read(restaurant, UUID.randomUUID()).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("AVAILABILITY_MISSING"));
	}

	@Test
	void anUnreachableOrNotIntegratedMenuIsNeverAnAssumedState() throws Exception {
		UUID restaurant = UUID.randomUUID();
		menuAnswers(MenuProductAvailabilityPort.Result.unavailable("MENU_TIMEOUT"));
		read(restaurant, UUID.randomUUID()).andExpect(status().isServiceUnavailable())
				.andExpect(jsonPath("$.code").value("MENU_UNAVAILABLE")).andExpect(jsonPath("$.retryable").value(true))
				.andExpect(header().string(HttpHeaders.RETRY_AFTER, "2")).andExpect(jsonPath("$.version").doesNotExist());

		menuAnswers(MenuProductAvailabilityPort.Result.unavailable("MENU_NOT_INTEGRATED"));
		read(restaurant, UUID.randomUUID()).andExpect(status().isServiceUnavailable())
				.andExpect(jsonPath("$.code").value("MENU_NOT_INTEGRATED")).andExpect(jsonPath("$.retryable").value(false));

		doThrow(new IllegalStateException("boom")).when(menu).read(any(), any());
		read(restaurant, UUID.randomUUID()).andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.code").value("MENU_UNAVAILABLE"));

		doReturn(null).when(menu).read(any(), any());
		read(restaurant, UUID.randomUUID()).andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.code").value("MENU_UNAVAILABLE"));
	}

	@Test
	void anAnswerAboutAnotherProductOrWithoutAStateIsNotPassedOn() throws Exception {
		UUID restaurant = UUID.randomUUID();
		UUID product = UUID.randomUUID();
		for (MenuProductAvailabilityPort.Result wrong : new MenuProductAvailabilityPort.Result[] {
				MenuProductAvailabilityPort.Result.found(new MenuProductAvailability(UUID.randomUUID(), ProductAvailabilityStatus.AVAILABLE, 1)),
				MenuProductAvailabilityPort.Result.found(new MenuProductAvailability(product, null, 1)),
				MenuProductAvailabilityPort.Result.found(new MenuProductAvailability(product, ProductAvailabilityStatus.AVAILABLE, -1)),
				MenuProductAvailabilityPort.Result.found(null),
				new MenuProductAvailabilityPort.Result(null, null, null) }) {
			menuAnswers(wrong);
			read(restaurant, product).andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.code").value("MENU_UNAVAILABLE"));
		}
	}
}
