package com.restofy.menu.api;

import com.restofy.menu.support.PublicMenuFixture;
import com.restofy.menu.support.TestKitchenCredentials;
import com.restofy.menu.support.TestKitchenCredentials.Spec;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.test.web.servlet.ResultActions;

import java.time.Instant;
import java.util.UUID;

import static com.restofy.menu.support.TestKitchenCredentials.commandBody;
import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * MENU-06, {@code GET /api/v1/internal/menu/kitchen/product-availability?productId=...} end to end: the current status and
 * availability version of one product, open or closed, for the Kitchen service; the version is the one a command's
 * {@code expectedVersion} must carry. Restaurant isolation, the answers shared with the command route, and the credential
 * rules of a read.
 */
class KitchenProductAvailabilityEndpointApiTests extends AbstractKitchenEndpointTest {

    private static String query(UUID productId) {
        return "productId=" + productId;
    }

    private ResultActions read(UUID productId) throws Exception {
        return readWith(TestKitchenCredentials.authorization(KITCHEN, KID, Spec.availability(ALPHA, query(productId))), query(productId));
    }

    private ResultActions readWith(String authorization, String query) throws Exception {
        String url = query == null || query.isEmpty() ? TestKitchenCredentials.AVAILABILITY : TestKitchenCredentials.AVAILABILITY + "?" + query;
        return mvc.perform(get(url).header(HttpHeaders.AUTHORIZATION, authorization));
    }

    @Test
    void anOpenProductIsReadWithItsStatusAndVersionOnly() throws Exception {
        read(product).andExpect(status().isOk()).andExpect(jsonPath("$.productId").value(product.toString()))
                .andExpect(jsonPath("$.status").value("AVAILABLE")).andExpect(jsonPath("$.version").value(0))
                .andExpect(jsonPath("$.length()").value(3))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, containsString("no-store")));
    }

    @Test
    void aClosedProductIsReadAfterTheCommandAndTheVersionIsTheOneACommandMustCarry() throws Exception {
        command(commandBody(UUID.randomUUID(), product, "OUT_OF_STOCK", "SOLD_OUT", 0L)).andExpect(status().isOk());
        read(product).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("OUT_OF_STOCK"))
                .andExpect(jsonPath("$.version").value(1));
        // The version that was read is accepted; the one before it is a stale command.
        command(commandBody(UUID.randomUUID(), product, "AVAILABLE", null, 0L)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("VERSION_CONFLICT"));
        command(commandBody(UUID.randomUUID(), product, "AVAILABLE", null, 1L)).andExpect(status().isOk());
        read(product).andExpect(jsonPath("$.status").value("AVAILABLE")).andExpect(jsonPath("$.version").value(2));
    }

    @Test
    void archivedAndUnpublishedProductsAreReadLikeTheCommandTreatsThem() throws Exception {
        UUID hidden = fixture.product(ALPHA, category, "Hidden",
                PublicMenuFixture.Spec.visible().archived().unpublished().availability("TEMPORARILY_CLOSED"));
        read(hidden).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("TEMPORARILY_CLOSED"))
                .andExpect(jsonPath("$.version").value(0));
    }

    @Test
    void anUnknownProductAndAnotherRestaurantsProductAreTheSameNotFound() throws Exception {
        UUID foreign = fixture.visible(BETA, fixture.root(BETA, "Main"), "Foreign");
        read(UUID.randomUUID()).andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("PRODUCT_NOT_FOUND"));
        read(foreign).andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("PRODUCT_NOT_FOUND"))
                .andExpect(jsonPath("$.status").value(404));
    }

    @Test
    void aProductWithoutAnAvailabilityRecordIsAvailabilityMissingAsForACommand() throws Exception {
        jdbc.update("DELETE FROM product_availability WHERE product_id = ?", product);
        read(product).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("AVAILABILITY_MISSING"));
    }

    @Test
    void aMissingOrMalformedProductIdIsInvalidQuery() throws Exception {
        for (String query : new String[] {"", "productId=", "productId=nope", "productId=12345"}) {
            readWith(TestKitchenCredentials.authorization(KITCHEN, KID, Spec.availability(ALPHA, query)), query)
                    .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_QUERY"));
        }
    }

    @Test
    void theProductIsPartOfTheSignedTarget() throws Exception {
        UUID other = fixture.visible(ALPHA, category, "Other");
        String forProduct = TestKitchenCredentials.authorization(KITCHEN, KID, Spec.availability(ALPHA, query(product)));
        readWith(forProduct, query(other)).andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("CALLER_REFUSED"));
        readWith(forProduct, "").andExpect(status().isForbidden());
        readWith(forProduct, query(product)).andExpect(status().isOk());
        // A read does not consume its credential: the same one reads again.
        readWith(forProduct, query(product)).andExpect(status().isOk());
    }

    @Test
    void onlyAnAuthorizedRestaurantAndKeyCanRead() throws Exception {
        String q = query(product);
        readWith(TestKitchenCredentials.authorization(KITCHEN, KID, Spec.availability(BETA, q)), q).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("CALLER_REFUSED"));
        readWith(TestKitchenCredentials.authorization(STRANGER, KID, Spec.availability(ALPHA, q)), q).andExpect(status().isUnauthorized());
        readWith(TestKitchenCredentials.authorization(UNLISTED, UNLISTED_KID, Spec.availability(ALPHA, q)), q)
                .andExpect(status().isForbidden());
        readWith(TestKitchenCredentials.unsecured(Spec.availability(ALPHA, q), KID), q).andExpect(status().isUnauthorized());
        mvc.perform(get(TestKitchenCredentials.AVAILABILITY + "?" + q)).andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("CALLER_REFUSED"));
        // A restaurant named in the query is ignored: the credential's restaurant decides.
        UUID foreign = fixture.visible(BETA, fixture.root(BETA, "Main"), "Foreign");
        String crossing = query(foreign) + "&restaurantId=" + BETA;
        readWith(TestKitchenCredentials.authorization(KITCHEN, KID, Spec.availability(ALPHA, crossing)), crossing)
                .andExpect(status().isNotFound());
    }

    @Test
    void theReadNeedsItsOwnScopeAndMethodAndNoBodyAndOtherScopesDoNotReachIt() throws Exception {
        String q = query(product);
        for (String scope : new String[] {TestKitchenCredentials.CLOSED_SCOPE, TestKitchenCredentials.COMMAND_SCOPE}) {
            readWith(TestKitchenCredentials.authorization(KITCHEN, KID, Spec.availability(ALPHA, q), Instant.now(),
                    c -> c.put("scope", scope)), q).andExpect(status().isForbidden());
        }
        readWith(TestKitchenCredentials.authorization(KITCHEN, KID, Spec.availability(ALPHA, q), Instant.now(),
                c -> c.put("method", "POST")), q).andExpect(status().isForbidden());
        mvc.perform(get(TestKitchenCredentials.AVAILABILITY + "?" + q).header(HttpHeaders.AUTHORIZATION,
                        TestKitchenCredentials.authorization(KITCHEN, KID, Spec.availability(ALPHA, q)))
                .content("{\"restaurantId\":\"" + BETA + "\"}")).andExpect(status().isForbidden());
        // POST to the read route is not a route of the contract.
        mvc.perform(post(TestKitchenCredentials.AVAILABILITY + "?" + q).header(HttpHeaders.AUTHORIZATION,
                TestKitchenCredentials.authorization(KITCHEN, KID, Spec.availability(ALPHA, q), Instant.now(),
                        c -> c.put("method", "POST")))).andExpect(status().isForbidden());
        // The read's scope reaches neither the list nor the command.
        closedProductsWith(TestKitchenCredentials.authorization(KITCHEN, KID, Spec.closed(ALPHA, null, ""), Instant.now(),
                c -> c.put("scope", TestKitchenCredentials.AVAILABILITY_SCOPE)), "").andExpect(status().isForbidden());
        byte[] body = commandBody(UUID.randomUUID(), product, "OUT_OF_STOCK", "SOLD_OUT", 0L);
        command(body, Spec.command(ALPHA, STAFF, body), c -> c.put("scope", TestKitchenCredentials.AVAILABILITY_SCOPE))
                .andExpect(status().isForbidden());
        assertEquals("AVAILABLE/0", state(product));
    }

    @Test
    void readingChangesNothing() throws Exception {
        int history = count("product_availability_history");
        int commands = count("product_availability_commands");
        int credentials = count("kitchen_used_credentials");
        read(product).andExpect(status().isOk());
        assertEquals("AVAILABLE/0", state(product));
        assertEquals(history, count("product_availability_history"));
        assertEquals(commands, count("product_availability_commands"));
        assertEquals(credentials, count("kitchen_used_credentials"));
    }
}
