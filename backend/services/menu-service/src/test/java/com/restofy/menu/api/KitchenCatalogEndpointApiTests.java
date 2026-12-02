package com.restofy.menu.api;

import com.restofy.menu.support.TestKitchenCredentials;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;

import java.util.UUID;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Real PostgreSQL and the real signed Kitchen-only security chain. */
class KitchenCatalogEndpointApiTests extends AbstractKitchenEndpointTest {

    private org.springframework.test.web.servlet.ResultActions catalog(String query) throws Exception {
        String path = TestKitchenCredentials.CATALOG + (query.isEmpty() ? "" : "?" + query);
        return mvc.perform(get(path).header(HttpHeaders.AUTHORIZATION,
                TestKitchenCredentials.authorization(KITCHEN, KID, TestKitchenCredentials.Spec.catalog(ALPHA, query))));
    }

    @Test
    void allActiveProductsAreListedWithAvailabilityAndStablePaging() throws Exception {
        UUID next = fixture.visible(ALPHA, category, "Zeytin");
        UUID draft = fixture.visible(ALPHA, category, "Ayran");
        jdbc.update("UPDATE products SET is_published = false WHERE id = ?", draft);
        jdbc.update("UPDATE products SET is_active = false WHERE id = ?", next);
        catalog("page=0&size=1").andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(2))
                .andExpect(jsonPath("$.items[0].productId").value(draft.toString()))
                .andExpect(jsonPath("$.items[0].status").value("AVAILABLE"))
                .andExpect(jsonPath("$.items[0].published").value(false));
        catalog("page=1&size=1").andExpect(status().isOk()).andExpect(jsonPath("$.items[0].productId").value(product.toString()));
    }

    @Test
    void filtersAndTenantScopeAreAppliedInsideMenu() throws Exception {
        UUID foreignCategory = fixture.root(BETA, "Foreign");
        UUID foreign = fixture.visible(BETA, foreignCategory, "Foreign soup");
        jdbc.update("UPDATE product_availability SET status='OUT_OF_STOCK', reason_code='SOLD_OUT', version=1 WHERE product_id=?", product);
        catalog("status=OUT_OF_STOCK").andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.items[0].productId").value(product.toString()));
        catalog("name=Pid").andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(1));
        catalog("name=Foreign").andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(0));
        catalog("status=AVAILABLE").andExpect(status().isOk()).andExpect(jsonPath("$.items[?(@.productId == '" + foreign + "')]").isEmpty());
    }

    @Test
    void invalidOrMisboundRequestsAreRejected() throws Exception {
        catalog("size=101").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_QUERY"));
        catalog("name=").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_QUERY"));
        catalog("status=NOPE").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_QUERY"));
        mvc.perform(get(TestKitchenCredentials.CATALOG)).andExpect(status().isUnauthorized());
        String forFirstPage = TestKitchenCredentials.authorization(KITCHEN, KID,
                TestKitchenCredentials.Spec.catalog(ALPHA, "page=0&size=1"));
        mvc.perform(get(TestKitchenCredentials.CATALOG + "?page=1&size=1")
                .header(HttpHeaders.AUTHORIZATION, forFirstPage)).andExpect(status().isForbidden());
        mvc.perform(get(TestKitchenCredentials.CATALOG + "?page=0&size=1")
                .header(HttpHeaders.AUTHORIZATION, TestKitchenCredentials.authorization(KITCHEN, KID,
                        TestKitchenCredentials.Spec.closed(ALPHA, null, "page=0&size=1")))).andExpect(status().isForbidden());
    }
}
