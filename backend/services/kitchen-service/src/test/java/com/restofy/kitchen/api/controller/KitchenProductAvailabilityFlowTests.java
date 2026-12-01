package com.restofy.kitchen.api.controller;

import com.restofy.kitchen.domain.enums.ProductAvailabilityStatus;
import com.restofy.kitchen.support.FakeMenuCatalogue;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static com.restofy.kitchen.support.KitchenTestAuth.admin;
import static com.restofy.kitchen.support.KitchenTestAuth.kitchen;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static com.restofy.kitchen.support.KitchenTestAuth.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * KITCHEN-03 / 3.3: close - reopen - close and the closed-products list against a stateful stand-in for the Menu
 * service (see {@link FakeMenuCatalogue}). Proves Kitchen's behaviour towards the proposed contract only; a real Menu
 * service is not integrated.
 */
@SpringBootTest
@AutoConfigureMockMvc
class KitchenProductAvailabilityFlowTests {

	@TestConfiguration(proxyBeanMethods = false)
	static class MenuStandIn {
		@Bean
		@Primary
		FakeMenuCatalogue fakeMenuCatalogue() {
			return new FakeMenuCatalogue();
		}
	}

	@Autowired
	private MockMvc mvc;
	@Autowired
	private JdbcTemplate jdbc;
	@Autowired
	private FakeMenuCatalogue menu;

	/** A command decided on {@code expectedVersion}, the availability version the staff member saw (K-2). */
	private ResultActions command(UUID restaurant, UUID actor, UUID product, UUID key, long expectedVersion, String json)
			throws Exception {
		String body = "{\"expectedVersion\":" + expectedVersion + "," + json.substring(1);
		return mvc.perform(patch("/api/v1/kitchen/products/" + product + "/availability").header("Idempotency-Key", key.toString())
				.contentType("application/json").content(body).with(kitchen(restaurant, actor)).with(csrf()));
	}

	private ResultActions closedList(UUID restaurant, String query) throws Exception {
		return mvc.perform(get("/api/v1/kitchen/products/closed" + query).with(kitchen(restaurant)));
	}

	private Map<String, Object> row(UUID restaurant, UUID key) {
		return jdbc.queryForMap("SELECT * FROM product_availability_commands WHERE restaurant_id = ? AND command_id = ?", restaurant, key);
	}

	private int rows(UUID restaurant) {
		return jdbc.queryForObject("SELECT count(*) FROM product_availability_commands WHERE restaurant_id = ?", Integer.class, restaurant);
	}

	@Test
	void closeReopenCloseKeepsEveryCommandOnRecordAndTheListFollowsMenu() throws Exception {
		UUID restaurant = UUID.randomUUID();
		UUID actor = UUID.randomUUID();
		UUID product = menu.addProduct(restaurant, "Burger", true, true);
		UUID closeOne = UUID.randomUUID();
		UUID reopen = UUID.randomUUID();
		UUID closeTwo = UUID.randomUUID();

		command(restaurant, actor, product, closeOne, 0, "{\"status\":\"OUT_OF_STOCK\",\"reasonCode\":\"STOCK\",\"reasonText\":\"Bitti\"}")
				.andExpect(status().isOk()).andExpect(jsonPath("$.version").value(1))
				.andExpect(jsonPath("$.outcome").value("APPLIED")).andExpect(jsonPath("$.replayed").value(false));
		closedList(restaurant, "").andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(1))
				.andExpect(jsonPath("$.content[0].productId").value(product.toString()))
				.andExpect(jsonPath("$.content[0].productName").value("Burger"))
				.andExpect(jsonPath("$.content[0].status").value("OUT_OF_STOCK"))
				.andExpect(jsonPath("$.content[0].reasonCode").value("STOCK"))
				.andExpect(jsonPath("$.content[0].reasonText").value("Bitti"))
				.andExpect(jsonPath("$.content[0].changedByUserId").value(actor.toString()))
				.andExpect(jsonPath("$.content[0].published").value(true));

		command(restaurant, actor, product, reopen, 1, "{\"status\":\"AVAILABLE\"}").andExpect(status().isOk())
				.andExpect(jsonPath("$.status").value("AVAILABLE")).andExpect(jsonPath("$.version").value(2));
		closedList(restaurant, "").andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(0))
				.andExpect(jsonPath("$.content").isEmpty());

		command(restaurant, actor, product, closeTwo, 2,
				"{\"status\":\"TEMPORARILY_CLOSED\",\"reasonCode\":\"EQUIPMENT\",\"reasonText\":\"Fritöz bozuldu\"}")
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.version").value(3));
		closedList(restaurant, "").andExpect(jsonPath("$.content[0].status").value("TEMPORARILY_CLOSED"))
				.andExpect(jsonPath("$.content[0].reasonCode").value("EQUIPMENT"))
				.andExpect(jsonPath("$.content[0].reasonText").value("Fritöz bozuldu"))
				.andExpect(jsonPath("$.content[0].version").value(3)).andExpect(jsonPath("$.content[0].active").value(true));

		// Kitchen's own log keeps all three commands; reopening did not erase why the product was closed first.
		assertEquals(3, rows(restaurant));
		Map<String, Object> first = row(restaurant, closeOne);
		assertEquals("OUT_OF_STOCK", first.get("target_status"));
		assertEquals("STOCK", first.get("reason_code"));
		assertEquals("Bitti", first.get("reason_text"));
		assertEquals("CONFIRMED", first.get("outcome"));
		assertEquals("AVAILABLE", row(restaurant, reopen).get("target_status"));
		assertNull(row(restaurant, reopen).get("reason_code"));
		assertEquals("TEMPORARILY_CLOSED", row(restaurant, closeTwo).get("target_status"));
		assertEquals(ProductAvailabilityStatus.TEMPORARILY_CLOSED, menu.statusOf(product));
	}

	@Test
	void reopeningNeverPublishesOrRestoresAProductAndTheListShowsBothFlags() throws Exception {
		UUID restaurant = UUID.randomUUID();
		UUID draft = menu.addProduct(restaurant, "Taslak ürün", false, true);
		UUID archived = menu.addProduct(restaurant, "Arşivdeki ürün", true, false);
		for (UUID product : List.of(draft, archived)) {
			command(restaurant, UUID.randomUUID(), product, UUID.randomUUID(), 0,
					"{\"status\":\"OUT_OF_STOCK\",\"reasonCode\":\"STOCK\"}").andExpect(status().isOk());
		}

		// Availability does not depend on publication or archiving (ADR-MENU-002): both are listed with Menu's raw flags.
		closedList(restaurant, "").andExpect(jsonPath("$.totalElements").value(2))
				.andExpect(jsonPath("$.content[0].productId").value(archived.toString()))
				.andExpect(jsonPath("$.content[0].published").value(true))
				.andExpect(jsonPath("$.content[0].active").value(false))
				.andExpect(jsonPath("$.content[1].published").value(false))
				.andExpect(jsonPath("$.content[1].active").value(true));
		command(restaurant, UUID.randomUUID(), draft, UUID.randomUUID(), 1, "{\"status\":\"AVAILABLE\"}")
				.andExpect(status().isOk()).andExpect(jsonPath("$.status").value("AVAILABLE"))
				.andExpect(jsonPath("$.published").doesNotExist());
		command(restaurant, UUID.randomUUID(), archived, UUID.randomUUID(), 1, "{\"status\":\"AVAILABLE\"}")
				.andExpect(status().isOk()).andExpect(jsonPath("$.status").value("AVAILABLE"));
		closedList(restaurant, "").andExpect(jsonPath("$.totalElements").value(0));
	}

	@Test
	void theSameStatusAgainIsNoChangeWhileARepeatOfACommandIsAReplay() throws Exception {
		UUID restaurant = UUID.randomUUID();
		UUID actor = UUID.randomUUID();
		UUID product = menu.addProduct(restaurant, "Burger", true, true);
		String close = "{\"status\":\"OUT_OF_STOCK\",\"reasonCode\":\"STOCK\"}";
		UUID first = UUID.randomUUID();
		command(restaurant, actor, product, first, 0, close).andExpect(jsonPath("$.outcome").value("APPLIED"));

		// A new decision that changes nothing.
		command(restaurant, actor, product, UUID.randomUUID(), 1, close).andExpect(status().isOk())
				.andExpect(jsonPath("$.outcome").value("NO_CHANGE")).andExpect(jsonPath("$.replayed").value(false))
				.andExpect(jsonPath("$.version").value(1));
		// The same status with another reason is a change.
		command(restaurant, actor, product, UUID.randomUUID(), 1, "{\"status\":\"OUT_OF_STOCK\",\"reasonCode\":\"SUPPLIER\"}")
				.andExpect(jsonPath("$.outcome").value("APPLIED")).andExpect(jsonPath("$.version").value(2));
		// The first command again: its first receipt, although the product has moved on.
		command(restaurant, actor, product, first, 0, close).andExpect(status().isOk())
				.andExpect(jsonPath("$.outcome").value("APPLIED")).andExpect(jsonPath("$.replayed").value(true))
				.andExpect(jsonPath("$.version").value(1));

		assertEquals(2L, menu.versionOf(product), "the replay applied nothing");
		closedList(restaurant, "").andExpect(jsonPath("$.content[0].reasonCode").value("SUPPLIER"))
				.andExpect(jsonPath("$.content[0].version").value(2));
	}

	@Test
	void aLostAnswerIsUnknownAndTheSameKeyLearnsWhatHappenedWithoutApplyingItTwice() throws Exception {
		UUID restaurant = UUID.randomUUID();
		UUID actor = UUID.randomUUID();
		UUID product = menu.addProduct(restaurant, "Burger", true, true);
		UUID key = UUID.randomUUID();
		String close = "{\"status\":\"OUT_OF_STOCK\",\"reasonCode\":\"STOCK\"}";

		menu.loseNextAnswer();
		command(restaurant, actor, product, key, 0, close).andExpect(status().isServiceUnavailable())
				.andExpect(jsonPath("$.code").value("MENU_UNAVAILABLE")).andExpect(jsonPath("$.retryable").value(true));
		assertEquals(ProductAvailabilityStatus.OUT_OF_STOCK, menu.statusOf(product), "Menu did apply it");
		assertEquals("UNCONFIRMED", row(restaurant, key).get("outcome"), "Kitchen does not claim to know");

		command(restaurant, actor, product, key, 0, close).andExpect(status().isOk())
				.andExpect(jsonPath("$.outcome").value("APPLIED")).andExpect(jsonPath("$.replayed").value(true))
				.andExpect(jsonPath("$.version").value(1));

		assertEquals(1L, menu.versionOf(product));
		assertEquals("CONFIRMED", row(restaurant, key).get("outcome"));
		assertEquals(1, rows(restaurant));
	}

	@Test
	void aLostAnswerRetriedAfterSomebodyElseReopenedTheProductDoesNotCloseItAgain() throws Exception {
		UUID restaurant = UUID.randomUUID();
		UUID actor = UUID.randomUUID();
		UUID product = menu.addProduct(restaurant, "Burger", true, true);
		UUID key = UUID.randomUUID();
		String close = "{\"status\":\"OUT_OF_STOCK\",\"reasonCode\":\"STOCK\"}";
		menu.loseNextAnswer();
		command(restaurant, actor, product, key, 0, close).andExpect(status().isServiceUnavailable());
		command(restaurant, UUID.randomUUID(), product, UUID.randomUUID(), 1, "{\"status\":\"AVAILABLE\"}")
				.andExpect(status().isOk());

		command(restaurant, actor, product, key, 0, close).andExpect(status().isOk())
				.andExpect(jsonPath("$.replayed").value(true)).andExpect(jsonPath("$.status").value("OUT_OF_STOCK"));

		assertEquals(ProductAvailabilityStatus.AVAILABLE, menu.statusOf(product), "the later decision stands");
		closedList(restaurant, "").andExpect(jsonPath("$.totalElements").value(0));
	}

	/** K-1: a closure needs a reason code, as in Menu. Kitchen refuses one without it; nothing is recorded or sent. */
	@Test
	void aClosureWithoutAReasonCodeIsRefusedByKitchenAndNeverShownAsClosed() throws Exception {
		UUID restaurant = UUID.randomUUID();
		UUID product = menu.addProduct(restaurant, "Burger", true, true);
		UUID key = UUID.randomUUID();

		command(restaurant, UUID.randomUUID(), product, key, 0, "{\"status\":\"TEMPORARILY_CLOSED\",\"reasonText\":\"Fritöz\"}")
				.andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("REASON_REQUIRED"))
				.andExpect(jsonPath("$.retryable").value(false));

		assertEquals(ProductAvailabilityStatus.AVAILABLE, menu.statusOf(product));
		assertEquals(0L, menu.versionOf(product), "Menu was not asked");
		assertEquals(0, rows(restaurant));
		closedList(restaurant, "").andExpect(jsonPath("$.totalElements").value(0));
	}

	@Test
	void whileMenuIsDownNeitherAChangeNorTheListPretendsAnything() throws Exception {
		UUID restaurant = UUID.randomUUID();
		UUID product = menu.addProduct(restaurant, "Burger", true, true);
		UUID key = UUID.randomUUID();
		menu.setReachable(false);
		try {
			command(restaurant, UUID.randomUUID(), product, key, 0, "{\"status\":\"OUT_OF_STOCK\",\"reasonCode\":\"STOCK\"}")
					.andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.code").value("MENU_UNAVAILABLE"));
			closedList(restaurant, "").andExpect(status().isServiceUnavailable())
					.andExpect(jsonPath("$.code").value("MENU_UNAVAILABLE")).andExpect(jsonPath("$.content").doesNotExist())
					.andExpect(jsonPath("$.detail").value(Matchers.containsString("does not mean that nothing is closed")));
		} finally {
			menu.setReachable(true);
		}
		assertEquals(ProductAvailabilityStatus.AVAILABLE, menu.statusOf(product));
		assertEquals("UNCONFIRMED", row(restaurant, key).get("outcome"));
	}

	@Test
	void anotherRestaurantNeitherSeesNorReopensAProduct() throws Exception {
		UUID owner = UUID.randomUUID();
		UUID intruder = UUID.randomUUID();
		UUID product = menu.addProduct(owner, "Burger", true, true);
		command(owner, UUID.randomUUID(), product, UUID.randomUUID(), 0, "{\"status\":\"OUT_OF_STOCK\",\"reasonCode\":\"STOCK\"}")
				.andExpect(status().isOk());

		closedList(intruder, "").andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(0));
		UUID key = UUID.randomUUID();
		command(intruder, UUID.randomUUID(), product, key, 0, "{\"status\":\"AVAILABLE\"}").andExpect(status().isNotFound())
				.andExpect(jsonPath("$.code").value("PRODUCT_NOT_FOUND"));

		assertEquals(ProductAvailabilityStatus.OUT_OF_STOCK, menu.statusOf(product));
		closedList(owner, "").andExpect(jsonPath("$.totalElements").value(1));
		assertEquals("REJECTED", row(intruder, key).get("outcome"));
	}

	@Test
	void aRepeatedReopenIsAskedFromMenuAgainAndNeverCreatesANewChange() throws Exception {
		UUID restaurant = UUID.randomUUID();
		UUID actor = UUID.randomUUID();
		UUID product = menu.addProduct(restaurant, "Burger", true, true);
		command(restaurant, actor, product, UUID.randomUUID(), 0, "{\"status\":\"OUT_OF_STOCK\",\"reasonCode\":\"STOCK\"}")
				.andExpect(status().isOk());
		UUID reopen = UUID.randomUUID();

		command(restaurant, actor, product, reopen, 1, "{\"status\":\"AVAILABLE\"}").andExpect(status().isOk())
				.andExpect(jsonPath("$.version").value(2));
		command(restaurant, actor, product, reopen, 1, "{\"status\":\"AVAILABLE\"}").andExpect(status().isOk())
				.andExpect(jsonPath("$.version").value(2));

		assertEquals(2L, menu.versionOf(product), "the repeat was answered by Menu without a second change");
		assertEquals(2, row(restaurant, reopen).get("attempt_count"));
		assertEquals(2, rows(restaurant));
		// The same key for a different intent is a conflict and never reaches Menu.
		command(restaurant, actor, product, reopen, 1, "{\"status\":\"OUT_OF_STOCK\",\"reasonCode\":\"STOCK\"}").andExpect(status().isConflict())
				.andExpect(jsonPath("$.code").value("COMMAND_ID_CONFLICT"));
		assertEquals(2L, menu.versionOf(product));
	}

	@Test
	void theListFiltersByStatusAndPagesDeterministicallyNewestClosingFirst() throws Exception {
		UUID restaurant = UUID.randomUUID();
		List<UUID> closedInOrder = new ArrayList<>();
		List<UUID> outOfStock = new ArrayList<>();
		for (int i = 0; i < 5; i++) {
			UUID product = menu.addProduct(restaurant, "Ürün " + i, true, true);
			boolean stock = i % 2 == 0;
			command(restaurant, UUID.randomUUID(), product, UUID.randomUUID(), 0,
					"{\"status\":\"" + (stock ? "OUT_OF_STOCK" : "TEMPORARILY_CLOSED") + "\",\"reasonCode\":\"STOCK\"}")
					.andExpect(status().isOk());
			closedInOrder.add(0, product);
			if (stock) {
				outOfStock.add(0, product);
			}
		}

		List<String> seen = new ArrayList<>();
		for (int page = 0; page < 3; page++) {
			String body = closedList(restaurant, "?size=2&page=" + page).andExpect(status().isOk())
					.andExpect(header().string("Cache-Control", Matchers.containsString("no-store")))
					.andExpect(jsonPath("$.totalElements").value(5)).andExpect(jsonPath("$.totalPages").value(3))
					.andExpect(jsonPath("$.page").value(page)).andExpect(jsonPath("$.size").value(2))
					.andReturn().getResponse().getContentAsString();
			for (UUID id : closedInOrder) {
				if (body.contains(id.toString())) {
					seen.add(id.toString());
				}
			}
		}
		assertEquals(closedInOrder.stream().map(UUID::toString).toList(), seen, "newest first, every product exactly once");
		closedList(restaurant, "?size=2&page=3").andExpect(status().isOk()).andExpect(jsonPath("$.content").isEmpty())
				.andExpect(jsonPath("$.totalElements").value(5));

		closedList(restaurant, "?status=OUT_OF_STOCK").andExpect(jsonPath("$.totalElements").value(3))
				.andExpect(jsonPath("$.content[0].productId").value(outOfStock.get(0).toString()))
				.andExpect(jsonPath("$.content[0].status").value("OUT_OF_STOCK"));
		closedList(restaurant, "?status=TEMPORARILY_CLOSED").andExpect(jsonPath("$.totalElements").value(2));
	}

	@Test
	void adminMayReadTheClosedListButNeverChangeAnything() throws Exception {
		UUID restaurant = UUID.randomUUID();
		UUID product = menu.addProduct(restaurant, "Burger", true, true);
		command(restaurant, UUID.randomUUID(), product, UUID.randomUUID(), 0, "{\"status\":\"OUT_OF_STOCK\",\"reasonCode\":\"STOCK\"}")
				.andExpect(status().isOk());

		mvc.perform(get("/api/v1/kitchen/products/closed").with(admin(restaurant))).andExpect(status().isOk())
				.andExpect(jsonPath("$.totalElements").value(1));
		mvc.perform(patch("/api/v1/kitchen/products/" + product + "/availability").header("Idempotency-Key", UUID.randomUUID().toString())
				.contentType("application/json").content("{\"expectedVersion\":1,\"status\":\"AVAILABLE\"}").with(admin(restaurant)).with(csrf()))
				.andExpect(status().isForbidden());

		assertEquals(ProductAvailabilityStatus.OUT_OF_STOCK, menu.statusOf(product));
		assertEquals(1, rows(restaurant));
	}

	// ---- K-2: decide on the version that was read ---------------------------------------------------------------

	private ResultActions current(UUID restaurant, UUID product) throws Exception {
		return mvc.perform(get("/api/v1/kitchen/products/" + product + "/availability").with(kitchen(restaurant)));
	}

	@Test
	void aStaffMemberReadsTheVersionOfAnOpenProductAndDecidesOnIt() throws Exception {
		UUID restaurant = UUID.randomUUID();
		UUID product = menu.addProduct(restaurant, "Burger", true, true);

		current(restaurant, product).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("AVAILABLE"))
				.andExpect(jsonPath("$.version").value(0));
		command(restaurant, UUID.randomUUID(), product, UUID.randomUUID(), 0, "{\"status\":\"OUT_OF_STOCK\",\"reasonCode\":\"STOCK\"}")
				.andExpect(status().isOk()).andExpect(jsonPath("$.version").value(1));
		current(restaurant, product).andExpect(jsonPath("$.status").value("OUT_OF_STOCK")).andExpect(jsonPath("$.version").value(1));
		// Another restaurant cannot read it.
		current(UUID.randomUUID(), product).andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("PRODUCT_NOT_FOUND"));
	}

	@Test
	void aCommandDecidedOnAnOlderVersionCannotOverwriteANewerState() throws Exception {
		UUID restaurant = UUID.randomUUID();
		UUID product = menu.addProduct(restaurant, "Burger", true, true);
		UUID late = UUID.randomUUID();
		// Both staff members saw version 0; the reopening is decided first but arrives after the closing.
		command(restaurant, UUID.randomUUID(), product, UUID.randomUUID(), 0, "{\"status\":\"OUT_OF_STOCK\",\"reasonCode\":\"STOCK\"}")
				.andExpect(status().isOk());
		command(restaurant, UUID.randomUUID(), product, late, 0, "{\"status\":\"TEMPORARILY_CLOSED\",\"reasonCode\":\"EQUIPMENT\"}")
				.andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("AVAILABILITY_CONFLICT"));

		assertEquals(ProductAvailabilityStatus.OUT_OF_STOCK, menu.statusOf(product), "the newer state stands");
		assertEquals(1L, menu.versionOf(product));
		assertEquals("REJECTED", row(restaurant, late).get("outcome"));
		int calls = menu.commandCalls();
		int reads = menu.readCalls();
		// The same stale command again is answered from the record; nothing is refreshed or retried on its own.
		command(restaurant, UUID.randomUUID(), product, late, 0, "{\"status\":\"TEMPORARILY_CLOSED\",\"reasonCode\":\"EQUIPMENT\"}");
		assertEquals(calls, menu.commandCalls());
		assertEquals(reads, menu.readCalls());
		// The staff member reads the product and decides anew, with a new key.
		current(restaurant, product).andExpect(jsonPath("$.version").value(1));
		command(restaurant, UUID.randomUUID(), product, UUID.randomUUID(), 1, "{\"status\":\"TEMPORARILY_CLOSED\",\"reasonCode\":\"EQUIPMENT\"}")
				.andExpect(status().isOk()).andExpect(jsonPath("$.version").value(2));
	}

	@Test
	void ofTwoSimultaneousDecisionsOnTheSameVersionOnlyOneIsApplied() throws Exception {
		UUID restaurant = UUID.randomUUID();
		UUID product = menu.addProduct(restaurant, "Burger", true, true);
		java.util.concurrent.CountDownLatch go = new java.util.concurrent.CountDownLatch(1);
		java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(2);
		try {
			List<java.util.concurrent.Future<Integer>> answers = new ArrayList<>();
			for (String json : List.of("{\"status\":\"OUT_OF_STOCK\",\"reasonCode\":\"STOCK\"}",
					"{\"status\":\"TEMPORARILY_CLOSED\",\"reasonCode\":\"EQUIPMENT\"}")) {
				answers.add(pool.submit(() -> {
					go.await();
					return command(restaurant, UUID.randomUUID(), product, UUID.randomUUID(), 0, json).andReturn().getResponse().getStatus();
				}));
			}
			go.countDown();
			List<Integer> statuses = new ArrayList<>();
			for (var answer : answers) {
				statuses.add(answer.get(30, java.util.concurrent.TimeUnit.SECONDS));
			}
			statuses.sort(null);
			assertEquals(List.of(200, 409), statuses, "one applied, the other refused as stale");
		} finally {
			pool.shutdownNow();
		}
		assertEquals(1L, menu.versionOf(product), "exactly one change");
		current(restaurant, product).andExpect(jsonPath("$.version").value(1));
	}
}
