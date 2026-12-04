package com.restofy.menu.api;

import com.restofy.menu.support.TestKitchenCredentials;
import com.restofy.menu.support.TestKitchenCredentials.Spec;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static com.restofy.menu.support.TestKitchenCredentials.commandBody;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * {@code POST /api/v1/internal/menu/kitchen/availability-commands} end to end on real PostgreSQL, through the real
 * security chain: the result of every command kind, idempotency, the optional expected version, tenant isolation, the
 * endpoint's error codes and the guarantee that nothing is written for a refused command.
 */
class KitchenAvailabilityEndpointApiTests extends AbstractKitchenEndpointTest {

    private static byte[] bytes(String json) {
        return json.getBytes(StandardCharsets.UTF_8);
    }

    @Test
    void closingAndReopeningAProductAnswers200WithTheOutcomeAndTheNewVersion() throws Exception {
        UUID closeId = UUID.randomUUID();
        command(commandBody(closeId, product, "OUT_OF_STOCK", "SOLD_OUT", null)).andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.outcome").value("APPLIED")).andExpect(jsonPath("$.replayed").value(false))
                .andExpect(jsonPath("$.status").value("OUT_OF_STOCK")).andExpect(jsonPath("$.version").value(1))
                .andExpect(jsonPath("$.length()").value(4));
        assertEquals("OUT_OF_STOCK/1", state(product));

        command(commandBody(UUID.randomUUID(), product, "AVAILABLE", null, null)).andExpect(status().isOk())
                .andExpect(jsonPath("$.outcome").value("APPLIED")).andExpect(jsonPath("$.status").value("AVAILABLE"))
                .andExpect(jsonPath("$.version").value(2));
        assertEquals("AVAILABLE/2", state(product));
        assertEquals(2, count("product_availability_history"));
        assertEquals(2, count("product_availability_commands"));
    }

    @Test
    void theAuthorOfTheChangeIsTheOnBehalfOfUserOfTheSignedCredential() throws Exception {
        command(commandBody(UUID.randomUUID(), product, "TEMPORARILY_CLOSED", "MAINTENANCE", null)).andExpect(status().isOk());
        assertEquals(STAFF.toString(), jdbc.queryForObject(
                "SELECT changed_by_user_id::text FROM product_availability WHERE product_id = ?", String.class, product));
        assertEquals(STAFF.toString(), jdbc.queryForObject(
                "SELECT requested_by_user_id::text FROM product_availability_commands", String.class));
    }

    @Test
    void aCommandThatChangesNothingIsNoChangeAndKeepsTheVersion() throws Exception {
        command(commandBody(UUID.randomUUID(), product, "OUT_OF_STOCK", "SOLD_OUT", null)).andExpect(status().isOk());
        command(commandBody(UUID.randomUUID(), product, "OUT_OF_STOCK", "SOLD_OUT", null)).andExpect(status().isOk())
                .andExpect(jsonPath("$.outcome").value("NO_CHANGE")).andExpect(jsonPath("$.replayed").value(false))
                .andExpect(jsonPath("$.version").value(1));
        assertEquals(1, count("product_availability_history"));
        assertEquals(2, count("product_availability_commands"));
    }

    @Test
    void theSameCommandAgainIsAReplayOfTheFirstReceiptAndAppliesNothing() throws Exception {
        UUID id = UUID.randomUUID();
        byte[] body = commandBody(id, product, "OUT_OF_STOCK", "SOLD_OUT", null);
        command(body).andExpect(status().isOk()).andExpect(jsonPath("$.replayed").value(false));
        // Something else changes the product in between: the replay must still answer with the FIRST receipt.
        command(commandBody(UUID.randomUUID(), product, "AVAILABLE", null, null)).andExpect(status().isOk());

        command(body).andExpect(status().isOk()).andExpect(jsonPath("$.outcome").value("APPLIED"))
                .andExpect(jsonPath("$.replayed").value(true)).andExpect(jsonPath("$.status").value("OUT_OF_STOCK"))
                .andExpect(jsonPath("$.version").value(1));
        assertEquals("AVAILABLE/2", state(product));
        assertEquals(2, count("product_availability_history"));
    }

    @Test
    void theSameCommandIdWithDifferentContentIsCommandConflict() throws Exception {
        UUID id = UUID.randomUUID();
        command(commandBody(id, product, "OUT_OF_STOCK", "SOLD_OUT", null)).andExpect(status().isOk());
        command(commandBody(id, product, "TEMPORARILY_CLOSED", "SOLD_OUT", null)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("COMMAND_CONFLICT"));
        command(commandBody(id, product, "OUT_OF_STOCK", "OTHER_REASON", null)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("COMMAND_CONFLICT"));
        assertEquals("OUT_OF_STOCK/1", state(product));
    }

    @Test
    void anExpectedVersionThatDiffersIsVersionConflictAndWritesNothing() throws Exception {
        command(commandBody(UUID.randomUUID(), product, "OUT_OF_STOCK", "SOLD_OUT", 5L)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("VERSION_CONFLICT"));
        assertEquals("AVAILABLE/0", state(product));
        assertEquals(0, count("product_availability_commands"));
        assertEquals(0, count("product_availability_history"));

        UUID id = UUID.randomUUID();
        command(commandBody(id, product, "OUT_OF_STOCK", "SOLD_OUT", 0L)).andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(1));
        command(commandBody(UUID.randomUUID(), product, "AVAILABLE", null, 0L)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("VERSION_CONFLICT"));
        assertEquals("OUT_OF_STOCK/1", state(product));
    }

    @Test
    void aProductWithoutAnAvailabilityRecordIsAvailabilityMissing() throws Exception {
        jdbc.update("DELETE FROM product_availability WHERE product_id = ?", product);
        command(commandBody(UUID.randomUUID(), product, "OUT_OF_STOCK", "SOLD_OUT", null)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("AVAILABILITY_MISSING"));
        assertEquals(0, count("product_availability_commands"));
    }

    @Test
    void anUnknownProductAndAnotherRestaurantsProductAreTheSameProductNotFound() throws Exception {
        UUID foreign = fixture.visible(BETA, fixture.root(BETA, "Main"), "Foreign");
        String unknown = command(commandBody(UUID.randomUUID(), UUID.randomUUID(), "OUT_OF_STOCK", "SOLD_OUT", null))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("PRODUCT_NOT_FOUND")).andReturn()
                .getResponse().getContentAsString();
        String other = command(commandBody(UUID.randomUUID(), foreign, "OUT_OF_STOCK", "SOLD_OUT", null))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("PRODUCT_NOT_FOUND")).andReturn()
                .getResponse().getContentAsString();
        assertEquals(unknown, other);
        assertEquals("AVAILABLE/0", state(foreign));
        assertEquals(0, count("product_availability_commands"));
    }

    @Test
    void theRestaurantComesOnlyFromTheVerifiedCredentialNotFromTheBodyOrHeaders() throws Exception {
        UUID foreign = fixture.visible(BETA, fixture.root(BETA, "Main"), "Foreign");
        String body = "{\"commandId\":\"" + UUID.randomUUID() + "\",\"productId\":\"" + foreign
                + "\",\"targetStatus\":\"OUT_OF_STOCK\",\"reasonCode\":\"SOLD_OUT\",\"restaurantId\":\"" + BETA + "\"}";
        String authorization = TestKitchenCredentials.authorization(KITCHEN, KID, Spec.command(ALPHA, STAFF, bytes(body)));
        mvc.perform(post(TestKitchenCredentials.COMMAND).header(HttpHeaders.AUTHORIZATION, authorization)
                .header("X-Restaurant-Id", BETA).header("X-Role", "ADMIN").header("X-User-Id", UUID.randomUUID())
                .contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("PRODUCT_NOT_FOUND"));
        assertEquals("AVAILABLE/0", state(foreign));

        // The same forged hints change nothing for a product the credential's restaurant does own.
        String own = "{\"commandId\":\"" + UUID.randomUUID() + "\",\"productId\":\"" + product
                + "\",\"targetStatus\":\"OUT_OF_STOCK\",\"reasonCode\":\"SOLD_OUT\",\"restaurantId\":\"" + BETA + "\"}";
        mvc.perform(post(TestKitchenCredentials.COMMAND).header(HttpHeaders.AUTHORIZATION,
                        TestKitchenCredentials.authorization(KITCHEN, KID, Spec.command(ALPHA, STAFF, bytes(own))))
                .header("X-Restaurant-Id", BETA).contentType(MediaType.APPLICATION_JSON).content(own)).andExpect(status().isOk());
        assertEquals("OUT_OF_STOCK/1", state(product));
        assertEquals(ALPHA.toString(), jdbc.queryForObject("SELECT restaurant_id::text FROM product_availability_commands", String.class));
    }

    @Test
    void closingWithoutAReasonIsInvalidCommandAndWritesNothing() throws Exception {
        command(commandBody(UUID.randomUUID(), product, "OUT_OF_STOCK", null, null)).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_COMMAND"));
        command(bytes("{\"commandId\":\"" + UUID.randomUUID() + "\",\"productId\":\"" + product
                + "\",\"targetStatus\":\"TEMPORARILY_CLOSED\",\"reasonCode\":\"  \"}")).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_COMMAND"));
        assertEquals("AVAILABLE/0", state(product));
        assertEquals(0, count("product_availability_commands"));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "{\"productId\":\"%P\",\"targetStatus\":\"AVAILABLE\"}",
            "{\"commandId\":\"%C\",\"targetStatus\":\"AVAILABLE\"}",
            "{\"commandId\":\"%C\",\"productId\":\"%P\"}",
            "{\"commandId\":\"%C\",\"productId\":\"%P\",\"targetStatus\":\"NOT_A_STATUS\"}",
            "{\"commandId\":\"%C\",\"productId\":\"%P\",\"targetStatus\":\"AVAILABLE\",\"expectedVersion\":-1}",
            "{\"commandId\":\"%C\",\"productId\":\"%P\",\"targetStatus\":\"AVAILABLE\",\"expectedVersion\":\"one\"}",
            "{\"commandId\":\"not-a-uuid\",\"productId\":\"%P\",\"targetStatus\":\"AVAILABLE\"}",
            "{\"commandId\":\"%C\",\"productId\":12,\"targetStatus\":\"AVAILABLE\"}"})
    void aWellFormedButUnacceptableCommandIsInvalidCommand(String template) throws Exception {
        String json = template.replace("%C", UUID.randomUUID().toString()).replace("%P", product.toString());
        command(bytes(json)).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_COMMAND"));
        assertEquals("AVAILABLE/0", state(product));
        assertEquals(0, count("product_availability_commands"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"{not json", "", "{\"commandId\":", "null this is not json", "}{"})
    void aBodyThatIsNotJsonIsMalformedRequestNeverACommandRejection(String json) throws Exception {
        command(bytes(json)).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("MALFORMED_REQUEST"));
        assertEquals(0, count("product_availability_commands"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"99999999999999999999", "-99999999999999999999", "9223372036854775808", "1e30", "-1e30", "1.5",
            "1.0", "\"1\"", "true"})
    void anExpectedVersionOutOfRangeOrNotAWholeNumberIsInvalidCommandNotMalformed(String version) throws Exception {
        // PR #50 review: valid JSON whose number does not fit a long was MALFORMED_REQUEST, so Kitchen retried it forever.
        String json = "{\"commandId\":\"" + UUID.randomUUID() + "\",\"productId\":\"" + product
                + "\",\"targetStatus\":\"OUT_OF_STOCK\",\"reasonCode\":\"SOLD_OUT\",\"expectedVersion\":" + version + "}";
        command(bytes(json)).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_COMMAND"));
        assertEquals("AVAILABLE/0", state(product));
        assertEquals(0, count("product_availability_commands"));
    }

    @Test
    void theLargestLongIsAValidExpectedVersionThatSimplyDoesNotMatch() throws Exception {
        command(commandBody(UUID.randomUUID(), product, "OUT_OF_STOCK", "SOLD_OUT", Long.MAX_VALUE)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("VERSION_CONFLICT"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"{\"expectedVersion\": 1e", "{\"expectedVersion\": 12", "{\"commandId\": 01}", "{\"expectedVersion\": 1.}"})
    void brokenJsonStaysMalformedEvenAroundNumbers(String json) throws Exception {
        // Jackson reports the first problem it meets while reading. A number that is out of range is read before a missing
        // closing brace, so such a body is INVALID_COMMAND: also correct, as no retry of it can ever succeed.
        command(bytes(json)).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("MALFORMED_REQUEST"));
    }

    @Test
    void validJsonOfTheWrongShapeIsInvalidCommand() throws Exception {
        for (String json : new String[] {"[]", "[1,2]", "\"text\"", "42"}) {
            command(bytes(json)).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_COMMAND"));
        }
        assertEquals(0, count("product_availability_commands"));
    }

    @Test
    void aNonJsonMediaTypeIs415WithoutAnyCommandCode() throws Exception {
        byte[] body = commandBody(UUID.randomUUID(), product, "OUT_OF_STOCK", "SOLD_OUT", null);
        String authorization = TestKitchenCredentials.authorization(KITCHEN, KID, Spec.command(ALPHA, STAFF, body));
        String answer = mvc.perform(post(TestKitchenCredentials.COMMAND).header(HttpHeaders.AUTHORIZATION, authorization)
                        .contentType(MediaType.TEXT_PLAIN).content(body)).andExpect(status().isUnsupportedMediaType()).andReturn()
                .getResponse().getContentAsString();
        assertFalse(answer.contains("INVALID_COMMAND") || answer.contains("COMMAND_CONFLICT"));
        assertEquals("AVAILABLE/0", state(product));
    }

    @Test
    void aBodyOverTheLimitIs413WithItsOwnCodeAndNothingIsWritten() throws Exception {
        byte[] body = ("{\"commandId\":\"" + UUID.randomUUID() + "\",\"productId\":\"" + product
                + "\",\"targetStatus\":\"OUT_OF_STOCK\",\"reasonCode\":\"SOLD_OUT\",\"reasonText\":\"" + "x".repeat(9000) + "\"}")
                .getBytes(StandardCharsets.UTF_8);
        command(body).andExpect(status().isContentTooLarge()).andExpect(jsonPath("$.code").value("REQUEST_TOO_LARGE"));
        assertEquals("AVAILABLE/0", state(product));
    }

    @Test
    void aFailedCommandIsNotRecordedSoTheSameCommandIdCanBeUsedAgainOnceFixed() throws Exception {
        UUID id = UUID.randomUUID();
        command(commandBody(id, product, "OUT_OF_STOCK", "SOLD_OUT", 9L)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("VERSION_CONFLICT"));
        assertEquals(0, count("product_availability_commands"));
        command(commandBody(id, product, "OUT_OF_STOCK", "SOLD_OUT", 0L)).andExpect(status().isOk())
                .andExpect(jsonPath("$.replayed").value(false));
    }

    @Test
    void manyConcurrentCopiesOfOneCommandApplyExactlyOnce() throws Exception {
        byte[] body = commandBody(UUID.randomUUID(), product, "OUT_OF_STOCK", "SOLD_OUT", null);
        int threads = 8;
        var start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        try {
            List<Future<String>> answers = new ArrayList<>();
            for (int i = 0; i < threads; i++) {
                answers.add(pool.submit(() -> {
                    start.await();
                    var result = command(body).andReturn().getResponse();
                    return result.getStatus() + " " + result.getContentAsString();
                }));
            }
            start.countDown();
            int replayed = 0;
            int first = 0;
            for (Future<String> answer : answers) {
                String text = answer.get();
                assertTrue(text.startsWith("200 "), text);
                assertTrue(text.contains("\"version\":1"), text);
                if (text.contains("\"replayed\":true")) {
                    replayed++;
                } else {
                    first++;
                }
            }
            assertEquals(1, first);
            assertEquals(threads - 1, replayed);
        } finally {
            pool.shutdownNow();
        }
        assertEquals("OUT_OF_STOCK/1", state(product));
        assertEquals(1, count("product_availability_history"));
        assertEquals(1, count("product_availability_commands"));
    }

    @Test
    void concurrentDifferentCommandsOnOneProductNeverLoseAnUpdateOrWriteHalfOfOne() throws Exception {
        int threads = 6;
        var start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        try {
            List<Future<Integer>> answers = new ArrayList<>();
            for (int i = 0; i < threads; i++) {
                String status = i % 2 == 0 ? "OUT_OF_STOCK" : "TEMPORARILY_CLOSED";
                byte[] body = commandBody(UUID.randomUUID(), product, status, "SOLD_OUT", null);
                answers.add(pool.submit(() -> {
                    start.await();
                    return command(body).andReturn().getResponse().getStatus();
                }));
            }
            start.countDown();
            for (Future<Integer> answer : answers) {
                assertEquals(200, answer.get());
            }
        } finally {
            pool.shutdownNow();
        }
        int version = jdbc.queryForObject("SELECT version FROM product_availability WHERE product_id = ?", Integer.class, product);
        assertEquals(count("product_availability_history"), version);
        assertEquals(threads, count("product_availability_commands"));
    }

    @Test
    void aSuccessIsOnlySentAfterTheTransactionIsCommitted() throws Exception {
        // The controller is not transactional, the service is: its commit has finished when the controller gets the result.
        Class<?> controller = Class.forName("com.restofy.menu.api.controller.KitchenAvailabilityController");
        for (var method : controller.getDeclaredMethods()) {
            assertNull(method.getAnnotation(org.springframework.transaction.annotation.Transactional.class));
        }
        assertNull(controller.getAnnotation(org.springframework.transaction.annotation.Transactional.class));
        // And a 200 is never answered before the row can be read by ANOTHER connection (the test's own, autocommit).
        UUID id = UUID.randomUUID();
        command(commandBody(id, product, "OUT_OF_STOCK", "SOLD_OUT", null)).andExpect(status().isOk());
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM product_availability_commands WHERE command_id = ?", Integer.class, id));
        assertEquals("OUT_OF_STOCK/1", state(product));
    }
}
