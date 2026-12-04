package com.restofy.menu.api;

import com.restofy.menu.application.security.TrustedOrderCallerProvider;
import com.restofy.menu.application.service.OrderCatalogService;
import com.restofy.menu.domain.exception.UnauthenticatedException;
import com.restofy.menu.support.PublicMenuFixture;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.util.List;
import java.util.UUID;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * No test caller imported and NO Order key configured: this is the production default. Every lookup is refused as
 * unauthenticated, whatever it asks, and the real HTTP route (a signed Order credential is the only way in) answers exactly 401
 * to everyone: forged identity headers (X-Restaurant-Id, X-Role, X-Service-Name), a CSRF token or a made-up credential open
 * nothing. The exact status matters: a missing route (404/405) would fail these tests.
 */
@SpringBootTest
@AutoConfigureMockMvc
class OrderCatalogProductionWiringTests {

    private static final String LOOKUP = "/api/v1/internal/menu/catalog/products:lookup";
    private static final UUID RESTAURANT = UUID.fromString("aaaaaaaa-0000-0000-0000-000000000001");

    @Autowired OrderCatalogService catalog;
    @Autowired TrustedOrderCallerProvider callers;
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;

    private PublicMenuFixture fixture;
    private UUID product;

    @BeforeEach
    void data() {
        fixture = new PublicMenuFixture(jdbc);
        product = fixture.visible(RESTAURANT, fixture.root(RESTAURANT, "Main"), "Pide");
    }

    @AfterEach
    void clean() {
        fixture.clean();
    }

    @Test
    void theProductionProviderNeverVouchesForAnyone() {
        assertTrue(callers.current().isEmpty());
    }

    @Test
    void everyLookupIsRefusedAsUnauthenticated() {
        List<UUID> oneProduct = List.of(product);
        assertThrows(UnauthenticatedException.class, () -> catalog.lookup(RESTAURANT, oneProduct));
        assertThrows(UnauthenticatedException.class, () -> catalog.lookup(RESTAURANT, List.of()));
        assertThrows(UnauthenticatedException.class, () -> catalog.lookup(null, null));
    }

    @Test
    void anUnauthenticatedPostToTheLookupRouteIsExactly401AndReadsNothing() throws Exception {
        String body = "{\"restaurantId\":\"" + RESTAURANT + "\",\"productIds\":[\"" + product + "\"]}";
        // The route exists; without a configured Order key nobody is trusted, so every POST is 401 (not 404/405: if the
        // route disappeared this test would fail). Forged identity headers, a CSRF token or a made-up credential change nothing.
        MockHttpServletRequestBuilder[] requests = {
                post(LOOKUP),
                post(LOOKUP).with(csrf()),
                post(LOOKUP).header("X-Role", "ADMIN").header("X-Restaurant-Id", RESTAURANT).header("X-Service-Name", "order-service")
                        .header("X-User-Id", UUID.randomUUID()),
                post(LOOKUP).header(HttpHeaders.AUTHORIZATION, "Service not.a.credential"),
                post(LOOKUP).header(HttpHeaders.AUTHORIZATION, "Bearer " + UUID.randomUUID())};
        for (MockHttpServletRequestBuilder request : requests) {
            mvc.perform(request.contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isUnauthorized())
                    .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                    .andExpect(content().string(not(containsString(product.toString()))));
        }
    }

    @Test
    void neighbouringPathsWithForgedIdentityHeadersGetTheirChainsExactRefusal() throws Exception {
        String body = "{\"restaurantId\":\"" + RESTAURANT + "\",\"productIds\":[\"" + product + "\"]}";
        // Internal prefix and unknown paths: no credential, so 401. Staff paths (/api/v1/menu/**): a GET without the Auth cookie
        // is 401, a POST without the staff CSRF/Origin proof is refused first with 403. Each status is exact, never a range.
        Object[][] cases = {
                {"/api/v1/internal/menu/catalog/products", 401, 401},
                {"/internal/v1/menu/catalog/products", 401, 401},
                {"/api/v1/menu/internal/catalog/products", 403, 401},
                {"/api/v1/menu/catalog/products:lookup", 403, 401}};
        for (Object[] c : cases) {
            String path = (String) c[0];
            mvc.perform(forged(post(path).with(csrf())).contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().is((int) c[1]));
            mvc.perform(forged(get(path))).andExpect(status().is((int) c[2]));
        }
    }

    private static MockHttpServletRequestBuilder forged(MockHttpServletRequestBuilder request) {
        return request.header("X-Role", "ADMIN").header("X-Restaurant-Id", RESTAURANT).header("X-Service-Name", "order-service")
                .header("X-User-Id", UUID.randomUUID());
    }
}
