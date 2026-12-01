package com.restofy.kitchen.api.controller;

import com.restofy.kitchen.application.contract.MenuAvailabilityReceipt;
import com.restofy.kitchen.application.contract.MenuCommandOutcome;
import com.restofy.kitchen.application.port.MenuAvailabilityPort;
import com.restofy.kitchen.domain.enums.ProductAvailabilityStatus;
import com.restofy.kitchen.infrastructure.config.MenuIntegrationConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import java.util.Map;
import java.util.UUID;

import static com.restofy.kitchen.support.KitchenTestAuth.csrf;
import static com.restofy.kitchen.support.KitchenTestAuth.kitchen;
import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * A command whose earlier attempt may have reached Menu stays "outcome unknown" when a later attempt of it finds the Menu
 * adapter switched off (e.g. Kitchen restarted without the caller key). The port here answers exactly what the switched
 * off adapter answers ({@code MENU_NOT_INTEGRATED}); a command that was never sent keeps today's answer.
 */
@SpringBootTest
@AutoConfigureMockMvc
class KitchenProductAvailabilityAfterUnknownAttemptTests {

	private static final MenuAvailabilityPort.Result OFF = MenuAvailabilityPort.Result.unavailable(MenuIntegrationConfiguration.NOT_INTEGRATED);

	@Autowired
	private MockMvc mvc;
	@Autowired
	private JdbcTemplate jdbc;
	@MockitoBean
	private MenuAvailabilityPort menu;

	private final UUID restaurant = UUID.randomUUID();
	private final UUID product = UUID.randomUUID();
	/** One staff member: the same Idempotency-Key from someone else would be another command. */
	private final UUID cook = UUID.randomUUID();

	private ResultActions send(UUID key) throws Exception {
		return mvc.perform(patch("/api/v1/kitchen/products/" + product + "/availability").header("Idempotency-Key", key.toString())
				.contentType("application/json").content("{\"expectedVersion\":0,\"status\":\"OUT_OF_STOCK\",\"reasonCode\":\"SOLD_OUT\"}")
				.with(kitchen(restaurant, cook)).with(csrf()));
	}

	private Map<String, Object> row(UUID key) {
		return jdbc.queryForMap("SELECT outcome, outcome_code, attempt_count FROM product_availability_commands "
				+ "WHERE restaurant_id = ? AND command_id = ?", restaurant, key);
	}

	private static void maybeApplied(ResultActions response) throws Exception {
		response.andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.code").value("MENU_UNAVAILABLE"))
				.andExpect(jsonPath("$.retryable").value(true)).andExpect(header().string("Retry-After", "2"))
				.andExpect(jsonPath("$.detail").value(containsString("may or may not have been applied")));
	}

	@Test
	void aTimeoutThenTheAdapterOffTwiceStaysUnknownAndKeepsTheTimeoutOnRecord() throws Exception {
		UUID key = UUID.randomUUID();
		when(menu.change(any())).thenReturn(MenuAvailabilityPort.Result.unavailable("MENU_TIMEOUT"), OFF, OFF);

		maybeApplied(send(key));
		maybeApplied(send(key));
		maybeApplied(send(key));

		Map<String, Object> stored = row(key);
		assertEquals("UNCONFIRMED", stored.get("outcome"));
		assertEquals("MENU_TIMEOUT", stored.get("outcome_code"), "the off adapter never overwrites the earlier unknown answer");
		assertEquals(3, stored.get("attempt_count"));
	}

	@Test
	void aCommandThatNeverReachedMenuKeepsTheNotIntegratedAnswer() throws Exception {
		UUID key = UUID.randomUUID();
		when(menu.change(any())).thenReturn(OFF);

		for (int attempt = 0; attempt < 2; attempt++) {
			send(key).andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.code").value("MENU_NOT_INTEGRATED"))
					.andExpect(jsonPath("$.retryable").value(false)).andExpect(header().doesNotExist("Retry-After"));
		}

		assertEquals("MENU_NOT_INTEGRATED", row(key).get("outcome_code"));
	}

	/** An earlier attempt counted but never answered (e.g. Kitchen stopped while it waited for Menu): it may have arrived. */
	@Test
	void anEarlierAttemptWithoutARecordedAnswerMayHaveBeenApplied() throws Exception {
		UUID key = UUID.randomUUID();
		when(menu.change(any())).thenReturn(OFF);
		send(key);
		jdbc.update("UPDATE product_availability_commands SET outcome_code = NULL WHERE restaurant_id = ? AND command_id = ?",
				restaurant, key);

		maybeApplied(send(key));

		assertNull(row(key).get("outcome_code"), "nothing is written over the unknown attempt");
	}

	@Test
	void anEarlierConfirmationStaysTheAnswerWhenTheAdapterIsOffLater() throws Exception {
		UUID key = UUID.randomUUID();
		when(menu.change(any())).thenReturn(MenuAvailabilityPort.Result.confirmed(
				new MenuAvailabilityReceipt(MenuCommandOutcome.APPLIED, false, ProductAvailabilityStatus.OUT_OF_STOCK, 3L)), OFF);

		send(key).andExpect(status().isOk());
		send(key).andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.code").value("MENU_UNAVAILABLE"))
				.andExpect(jsonPath("$.detail").value(containsString("confirmed this command earlier")));

		assertEquals("CONFIRMED", row(key).get("outcome"));
	}
}
