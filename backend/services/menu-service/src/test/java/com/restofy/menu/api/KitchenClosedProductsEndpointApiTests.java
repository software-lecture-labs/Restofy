package com.restofy.menu.api;

import com.restofy.menu.support.TestKitchenCredentials;
import com.restofy.menu.support.TestKitchenCredentials.Spec;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static com.restofy.menu.support.TestKitchenCredentials.commandBody;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * {@code GET /api/v1/internal/menu/kitchen/closed-products} end to end: the response shape, the status filter, the order and
 * paging, restaurant isolation, the query being part of the signed target, and the credential rules of a read.
 */
class KitchenClosedProductsEndpointApiTests extends AbstractKitchenEndpointTest {

    private static final java.time.Instant CLOSING_BASE = java.time.Instant.parse("2026-01-01T10:00:00Z");

    /** Closes {@code count} new products one after the other (so their closing times differ) and returns them oldest first. */
    private List<UUID> close(int count, String status) throws Exception {
        List<UUID> ids = new ArrayList<>();
        for (int i = 0; i < count; i++) {
            UUID id = fixture.visible(ALPHA, category, "Closed " + status + " " + i);
            command(commandBody(UUID.randomUUID(), id, status, "SOLD_OUT", null)).andExpect(status().isOk());
            // Distinct, increasing closing times set explicitly: the order does not depend on how fast the commands ran.
            jdbc.update("UPDATE product_availability SET changed_at = ? WHERE product_id = ?",
                    java.sql.Timestamp.from(CLOSING_BASE.plusSeconds(ids.size())), id);
            ids.add(id);
        }
        return ids;
    }

    @Test
    void anEmptyListHasTheDocumentedShape() throws Exception {
        closedProducts("").andExpect(status().isOk()).andExpect(jsonPath("$.items").isArray())
                .andExpect(jsonPath("$.items.length()").value(0)).andExpect(jsonPath("$.totalElements").value(0))
                .andExpect(jsonPath("$.page").value(0)).andExpect(jsonPath("$.size").value(20))
                .andExpect(jsonPath("$.length()").value(4));
    }

    @Test
    void aClosedProductIsListedWithItsFieldsAndTheVersionToUseAsExpectedVersion() throws Exception {
        UUID closed = close(1, "OUT_OF_STOCK").getFirst();
        closedProducts("").andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.items[0].productId").value(closed.toString()))
                .andExpect(jsonPath("$.items[0].productName").value("Closed OUT_OF_STOCK 0"))
                .andExpect(jsonPath("$.items[0].status").value("OUT_OF_STOCK"))
                .andExpect(jsonPath("$.items[0].reasonCode").value("SOLD_OUT"))
                .andExpect(jsonPath("$.items[0].changedByUserId").value(STAFF.toString()))
                .andExpect(jsonPath("$.items[0].version").value(1)).andExpect(jsonPath("$.items[0].active").value(true))
                .andExpect(jsonPath("$.items[0].published").value(true)).andExpect(jsonPath("$.items[0].changedAt").exists());
        // An available product is never listed, a reopened one disappears.
        command(commandBody(UUID.randomUUID(), closed, "AVAILABLE", null, 1L)).andExpect(status().isOk());
        closedProducts("").andExpect(jsonPath("$.totalElements").value(0));
    }

    @Test
    void theStatusFilterKeepsOnlyTheRequestedClosedStatuses() throws Exception {
        List<UUID> stock = close(2, "OUT_OF_STOCK");
        List<UUID> closed = close(1, "TEMPORARILY_CLOSED");
        closedProducts("status=OUT_OF_STOCK").andExpect(jsonPath("$.totalElements").value(2))
                .andExpect(jsonPath("$.items[*].status").value(org.hamcrest.Matchers.everyItem(org.hamcrest.Matchers.is("OUT_OF_STOCK"))));
        closedProducts("status=TEMPORARILY_CLOSED").andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.items[0].productId").value(closed.getFirst().toString()));
        closedProducts("status=OUT_OF_STOCK&status=TEMPORARILY_CLOSED").andExpect(jsonPath("$.totalElements").value(3));
        closedProducts("status=OUT_OF_STOCK,TEMPORARILY_CLOSED").andExpect(jsonPath("$.totalElements").value(3));
        closedProducts("").andExpect(jsonPath("$.totalElements").value(3));
        assertEquals(2, stock.size());
    }

    @Test
    void newestClosingFirstAndPagingAgreesWithTheTotal() throws Exception {
        List<UUID> ids = close(5, "OUT_OF_STOCK");
        List<UUID> newestFirst = new ArrayList<>(ids.reversed());
        closedProducts("page=0&size=2").andExpect(jsonPath("$.items.length()").value(2)).andExpect(jsonPath("$.totalElements").value(5))
                .andExpect(jsonPath("$.page").value(0)).andExpect(jsonPath("$.size").value(2))
                .andExpect(jsonPath("$.items[0].productId").value(newestFirst.get(0).toString()))
                .andExpect(jsonPath("$.items[1].productId").value(newestFirst.get(1).toString()));
        closedProducts("page=1&size=2").andExpect(jsonPath("$.items.length()").value(2)).andExpect(jsonPath("$.page").value(1))
                .andExpect(jsonPath("$.items[0].productId").value(newestFirst.get(2).toString()))
                .andExpect(jsonPath("$.items[1].productId").value(newestFirst.get(3).toString()));
        closedProducts("page=2&size=2").andExpect(jsonPath("$.items.length()").value(1)).andExpect(jsonPath("$.totalElements").value(5))
                .andExpect(jsonPath("$.items[0].productId").value(newestFirst.get(4).toString()));
        closedProducts("page=3&size=2").andExpect(jsonPath("$.items.length()").value(0)).andExpect(jsonPath("$.totalElements").value(5));
    }

    @Test
    void anotherRestaurantsClosedProductsAreNeverListed() throws Exception {
        close(1, "OUT_OF_STOCK");
        UUID foreign = fixture.visible(BETA, fixture.root(BETA, "Main"), "Foreign");
        jdbc.update("UPDATE product_availability SET status='OUT_OF_STOCK', reason_code='SOLD_OUT', version = 1 WHERE product_id = ?", foreign);
        closedProducts("").andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.items[?(@.productId == '" + foreign + "')]").isEmpty());
    }

    @Test
    void invalidFiltersAndPagingAreRejectedNotClamped() throws Exception {
        for (String query : new String[] {"status=AVAILABLE", "status=NOPE", "status=", "page=-1", "size=0", "size=101", "size=-5",
                "page=abc", "size=abc", "page=1.5"}) {
            closedProducts(query).andExpect(status().isBadRequest());
        }
        closedProducts("size=100").andExpect(status().isOk()).andExpect(jsonPath("$.size").value(100));
        closedProducts("size=1").andExpect(status().isOk());
    }

    @Test
    void aPageWhoseRowOffsetDoesNotFitAnIntIs400NotA500() throws Exception {
        // PR #50 review: page=30000000&size=100 overflowed the offset and answered 500.
        for (String query : new String[] {"page=30000000&size=100", "page=21474837&size=100", "page=2147483647&size=2",
                "page=2147483647&size=100"}) {
            closedProducts(query).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_QUERY"));
        }
        // Exactly at the limit (offset <= Integer.MAX_VALUE) is a valid, empty page.
        for (String query : new String[] {"page=21474836&size=100", "page=2147483647&size=1"}) {
            closedProducts(query).andExpect(status().isOk()).andExpect(jsonPath("$.items.length()").value(0));
        }
    }

    @Test
    void refusedQueriesCarryAMachineCode() throws Exception {
        for (String query : new String[] {"status=AVAILABLE", "status=NOPE", "status=", "page=-1", "size=0", "size=101", "page=abc",
                "size=1.5"}) {
            closedProducts(query).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_QUERY"));
        }
    }

    @Test
    void theQueryStringIsPartOfTheSignedTarget() throws Exception {
        close(3, "OUT_OF_STOCK");
        String credentialForPageZero = TestKitchenCredentials.authorization(KITCHEN, KID, Spec.closed(ALPHA, null, "page=0&size=1"));
        closedProductsWith(credentialForPageZero, "page=0&size=1").andExpect(status().isOk());
        // The same credential with another page, another size, an extra filter or no query at all is not accepted.
        for (String other : new String[] {"page=1&size=1", "page=0&size=2", "page=0&size=1&status=TEMPORARILY_CLOSED", "", "size=1&page=0"}) {
            closedProductsWith(credentialForPageZero, other).andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("CALLER_REFUSED"));
        }
        // A credential signed without the query cannot be used with one.
        closedProductsWith(TestKitchenCredentials.authorization(KITCHEN, KID, Spec.closed(ALPHA, null, "")), "size=1")
                .andExpect(status().isForbidden());
    }

    @Test
    void onBehalfOfIsOptionalForAReadButStillValidatedWhenPresent() throws Exception {
        closedProductsWith(TestKitchenCredentials.authorization(KITCHEN, KID, Spec.closed(ALPHA, STAFF, "")), "").andExpect(status().isOk());
        closedProductsWith(TestKitchenCredentials.authorization(KITCHEN, KID, Spec.closed(ALPHA, null, "")), "").andExpect(status().isOk());
        closedProductsWith(TestKitchenCredentials.authorization(KITCHEN, KID, Spec.closed(ALPHA, null, ""), java.time.Instant.now(),
                c -> c.put("on_behalf_of", "nope")), "").andExpect(status().isForbidden());
    }

    @Test
    void theListNeedsItsOwnScopeAndMethodAndNoBody() throws Exception {
        String commandScope = TestKitchenCredentials.authorization(KITCHEN, KID, Spec.closed(ALPHA, null, ""), java.time.Instant.now(),
                c -> c.put("scope", TestKitchenCredentials.COMMAND_SCOPE));
        closedProductsWith(commandScope, "").andExpect(status().isForbidden());
        String post = TestKitchenCredentials.authorization(KITCHEN, KID, Spec.closed(ALPHA, null, ""), java.time.Instant.now(),
                c -> c.put("method", "POST"));
        closedProductsWith(post, "").andExpect(status().isForbidden());
        // A body on a GET must match the signed (empty) body.
        mvc.perform(get(TestKitchenCredentials.CLOSED).header(HttpHeaders.AUTHORIZATION,
                        TestKitchenCredentials.authorization(KITCHEN, KID, Spec.closed(ALPHA, null, "")))
                .content("{\"restaurantId\":\"" + BETA + "\"}")).andExpect(status().isForbidden());
    }

    @Test
    void onlyAnAuthorizedRestaurantAndKeyCanRead() throws Exception {
        closedProductsWith(TestKitchenCredentials.authorization(KITCHEN, KID, Spec.closed(BETA, null, "")), "")
                .andExpect(status().isForbidden());
        closedProductsWith(TestKitchenCredentials.authorization(STRANGER, KID, Spec.closed(ALPHA, null, "")), "")
                .andExpect(status().isUnauthorized());
        mvc.perform(get(TestKitchenCredentials.CLOSED)).andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("CALLER_REFUSED"));
        // A restaurant named in the query is ignored for authorization: the credential's restaurant decides.
        close(1, "OUT_OF_STOCK");
        String query = "restaurantId=" + BETA;
        closedProductsWith(TestKitchenCredentials.authorization(KITCHEN, KID, Spec.closed(ALPHA, null, query)), query)
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(1));
    }

    @Test
    void theListIsNeverCached() throws Exception {
        closedProducts("").andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string(HttpHeaders.CACHE_CONTROL,
                        org.hamcrest.Matchers.containsString("no-store")));
    }
}
