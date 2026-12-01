package com.restofy.kitchen.api.controller;

import com.restofy.kitchen.application.contract.MenuAvailabilityCommand;
import com.restofy.kitchen.application.contract.MenuAvailabilityReceipt;
import com.restofy.kitchen.application.contract.MenuCommandOutcome;
import com.restofy.kitchen.application.port.MenuAvailabilityPort;
import com.restofy.kitchen.application.port.MenuProductAvailabilityPort;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static com.restofy.kitchen.support.KitchenTestAuth.csrf;
import static com.restofy.kitchen.support.KitchenTestAuth.kitchen;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * K-2 on the staff API against a real PostgreSQL and programmable stand-ins for both Menu ports: every availability command
 * carries the version it was decided on; it is required, read strictly, part of the command's idempotency content, kept
 * with the record and sent unchanged on every attempt; a VERSION_CONFLICT is final and Kitchen neither reads the product
 * nor tries again on its own. Records from before K-2 (no version) are never sent again.
 */
@SpringBootTest
@AutoConfigureMockMvc
class KitchenProductAvailabilityVersionApiTests {

	private static final String KEY = "Idempotency-Key";

	@Autowired
	private MockMvc mvc;
	@Autowired
	private JdbcTemplate jdbc;
	@MockitoBean
	private MenuAvailabilityPort menu;
	@MockitoBean
	private MenuProductAvailabilityPort reads;

	private ResultActions send(UUID restaurant, UUID actor, UUID product, UUID key, String json) throws Exception {
		return mvc.perform(patch("/api/v1/kitchen/products/" + product + "/availability").header(KEY, key.toString())
				.contentType("application/json").content(json).with(kitchen(restaurant, actor)).with(csrf()));
	}

	private static String close(String version) {
		return "{\"status\":\"OUT_OF_STOCK\",\"reasonCode\":\"STOCK\",\"expectedVersion\":" + version + "}";
	}

	private void menuConfirms() {
		doAnswer(call -> {
			MenuAvailabilityCommand c = call.getArgument(0);
			return MenuAvailabilityPort.Result.confirmed(new MenuAvailabilityReceipt(MenuCommandOutcome.APPLIED, false,
					c.targetStatus(), c.expectedVersion() + 1));
		}).when(menu).change(any());
	}

	private Map<String, Object> row(UUID restaurant, UUID key) {
		return jdbc.queryForMap("SELECT * FROM product_availability_commands WHERE restaurant_id = ? AND command_id = ?", restaurant, key);
	}

	private int rows(UUID restaurant) {
		return jdbc.queryForObject("SELECT count(*) FROM product_availability_commands WHERE restaurant_id = ?", Integer.class, restaurant);
	}

	@Test
	void aCommandWithoutAVersionIsRefusedForEveryStatusBeforeAnythingIsStoredOrSent() throws Exception {
		UUID restaurant = UUID.randomUUID();
		menuConfirms();
		for (String json : List.of("{\"status\":\"OUT_OF_STOCK\",\"reasonCode\":\"STOCK\"}",
				"{\"status\":\"TEMPORARILY_CLOSED\",\"reasonCode\":\"EQUIPMENT\",\"expectedVersion\":null}",
				"{\"status\":\"AVAILABLE\"}")) {
			send(restaurant, UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), json).andExpect(status().isBadRequest())
					.andExpect(jsonPath("$.code").value("EXPECTED_VERSION_REQUIRED")).andExpect(jsonPath("$.retryable").value(false));
		}
		verifyNoInteractions(menu, reads);
		assertEquals(0, rows(restaurant));
	}

	@Test
	void aVersionIsAWholeNonNegativeNumberAndNeverConverted() throws Exception {
		UUID restaurant = UUID.randomUUID();
		menuConfirms();
		for (String version : List.of("1.5", "\"1\"", "-1", "99999999999999999999", "true", "{}", "1e3")) {
			send(restaurant, UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), close(version)).andExpect(status().isBadRequest());
		}
		verifyNoInteractions(menu, reads);
		assertEquals(0, rows(restaurant));
	}

	@Test
	void theVersionIsKeptWithTheRecordAndSentAsItWasGiven() throws Exception {
		UUID restaurant = UUID.randomUUID();
		UUID actor = UUID.randomUUID();
		UUID product = UUID.randomUUID();
		UUID key = UUID.randomUUID();
		menuConfirms();

		send(restaurant, actor, product, key, close("5")).andExpect(status().isOk()).andExpect(jsonPath("$.version").value(6));

		ArgumentCaptor<MenuAvailabilityCommand> sent = ArgumentCaptor.forClass(MenuAvailabilityCommand.class);
		verify(menu).change(sent.capture());
		assertEquals(5L, sent.getValue().expectedVersion());
		assertEquals(5L, row(restaurant, key).get("expected_version"));
		verifyNoInteractions(reads);
	}

	@Test
	void theSameKeyWithTheSameVersionIsARepeatAndWithAnotherVersionAConflictThatIsNotSent() throws Exception {
		UUID restaurant = UUID.randomUUID();
		UUID actor = UUID.randomUUID();
		UUID product = UUID.randomUUID();
		UUID key = UUID.randomUUID();
		doReturn(MenuAvailabilityPort.Result.unavailable("TIMEOUT")).when(menu).change(any());

		send(restaurant, actor, product, key, close("3")).andExpect(status().isServiceUnavailable())
				.andExpect(jsonPath("$.code").value("MENU_UNAVAILABLE"));
		for (String other : List.of("2", "4", "0")) {
			send(restaurant, actor, product, key, close(other)).andExpect(status().isConflict())
					.andExpect(jsonPath("$.code").value("COMMAND_ID_CONFLICT"));
		}
		verify(menu, times(1)).change(any());

		// The outcome is still unknown; the repeat with the first version asks Menu again with exactly that version.
		menuConfirms();
		send(restaurant, actor, product, key, close("3")).andExpect(status().isOk());
		ArgumentCaptor<MenuAvailabilityCommand> sent = ArgumentCaptor.forClass(MenuAvailabilityCommand.class);
		verify(menu, times(2)).change(sent.capture());
		assertEquals(List.of(3L, 3L), sent.getAllValues().stream().map(MenuAvailabilityCommand::expectedVersion).toList());
		assertEquals(3L, row(restaurant, key).get("expected_version"));
		assertEquals("CONFIRMED", row(restaurant, key).get("outcome"));
		assertEquals(1, rows(restaurant));
	}

	@Test
	void aVersionConflictIsFinalKitchenNeitherReadsTheProductNorTriesAgain() throws Exception {
		UUID restaurant = UUID.randomUUID();
		UUID actor = UUID.randomUUID();
		UUID product = UUID.randomUUID();
		UUID key = UUID.randomUUID();
		doReturn(MenuAvailabilityPort.Result.rejected(MenuAvailabilityPort.Kind.VERSION_CONFLICT, "VERSION_CONFLICT"))
				.when(menu).change(any());

		send(restaurant, actor, product, key, close("1")).andExpect(status().isConflict())
				.andExpect(jsonPath("$.code").value("AVAILABILITY_CONFLICT")).andExpect(jsonPath("$.retryable").value(false));
		// The same command again is answered from the record: not sent, not refreshed.
		send(restaurant, actor, product, key, close("1")).andExpect(status().isConflict())
				.andExpect(jsonPath("$.code").value("AVAILABILITY_CONFLICT"));

		verify(menu, times(1)).change(any());
		verifyNoInteractions(reads);
		Map<String, Object> record = row(restaurant, key);
		assertEquals("REJECTED", record.get("outcome"));
		assertEquals("VERSION_CONFLICT", record.get("outcome_code"));
		assertEquals(1L, record.get("expected_version"));
	}

	@Test
	void aRecordFromBeforeK2IsNeverSentAgainAndKeepsItsMissingVersion() throws Exception {
		UUID restaurant = UUID.randomUUID();
		UUID actor = UUID.randomUUID();
		UUID product = UUID.randomUUID();
		UUID key = UUID.randomUUID();
		menuConfirms();
		// Recorded before V134: sent without a version, outcome unknown.
		jdbc.update("INSERT INTO product_availability_commands (id, restaurant_id, command_id, product_id, target_status, "
				+ "reason_code, reason_text, requested_by_user_id, requested_at, outcome, outcome_code, attempt_count) "
				+ "VALUES (?, ?, ?, ?, 'OUT_OF_STOCK', 'STOCK', NULL, ?, now(), 'UNCONFIRMED', 'MENU_UNAVAILABLE', 1)",
				UUID.randomUUID(), restaurant, key, product, actor);
		Map<String, Object> before = row(restaurant, key);

		send(restaurant, actor, product, key, "{\"status\":\"OUT_OF_STOCK\",\"reasonCode\":\"STOCK\"}")
				.andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("EXPECTED_VERSION_REQUIRED"));
		for (String version : List.of("0", "1", "7")) {
			send(restaurant, actor, product, key, close(version)).andExpect(status().isConflict())
					.andExpect(jsonPath("$.code").value("COMMAND_ID_CONFLICT"));
		}

		verifyNoInteractions(menu, reads);
		assertEquals(before, row(restaurant, key), "no attempt counted, nothing changed");
		assertNull(row(restaurant, key).get("expected_version"), "no version is invented for it");
		// A new decision with a new key is an ordinary command.
		send(restaurant, actor, product, UUID.randomUUID(), close("0")).andExpect(status().isOk());
	}
}
