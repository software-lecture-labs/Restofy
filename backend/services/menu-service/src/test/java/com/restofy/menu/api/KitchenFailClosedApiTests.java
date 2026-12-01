package com.restofy.menu.api;

import com.restofy.menu.application.security.TrustedKitchenCallerProvider;
import com.restofy.menu.support.PublicMenuFixture;
import com.restofy.menu.support.TestKitchenCredentials;
import com.restofy.menu.support.TestKitchenCredentials.Spec;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;

import java.security.KeyPair;
import java.util.UUID;

import static com.restofy.menu.support.TestKitchenCredentials.commandBody;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The production defaults: nothing configured. Whatever the credential is, no Kitchen request gets in (401), and the
 * production caller provider vouches for nobody outside a verified request. A key without any restaurant entry is
 * 403 for everything (see {@link KitchenKeysWithoutRestaurantsApiTests}).
 */
@SpringBootTest
@AutoConfigureMockMvc
class KitchenFailClosedApiTests {

    private static final UUID RESTAURANT = UUID.fromString("aaaaaaaa-0000-0000-0000-000000000001");
    private static final UUID STAFF = UUID.fromString("dddddddd-0000-0000-0000-000000000004");

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired TrustedKitchenCallerProvider callers;

    private PublicMenuFixture fixture;

    @AfterEach
    void clean() {
        jdbc.update("DELETE FROM product_availability_commands");
        if (fixture != null) {
            fixture.clean();
        }
    }

    @Test
    void theProductionProviderVouchesForNobodyOutsideAVerifiedRequest() {
        assertTrue(callers.current().isEmpty());
    }

    @Test
    void withNoKeysConfiguredEveryKitchenRequestIs401EvenWithAWellFormedCredential() throws Exception {
        fixture = new PublicMenuFixture(jdbc);
        UUID product = fixture.visible(RESTAURANT, fixture.root(RESTAURANT, "Main"), "Pide");
        KeyPair anyKey = TestKitchenCredentials.newKey();
        byte[] body = commandBody(UUID.randomUUID(), product, "OUT_OF_STOCK", "SOLD_OUT", null);
        String credential = TestKitchenCredentials.authorization(anyKey, "kitchen-1", Spec.command(RESTAURANT, STAFF, body));

        mvc.perform(post(TestKitchenCredentials.COMMAND).header(HttpHeaders.AUTHORIZATION, credential)
                .contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("CALLER_REFUSED"));
        mvc.perform(get(TestKitchenCredentials.CLOSED).header(HttpHeaders.AUTHORIZATION,
                        TestKitchenCredentials.authorization(anyKey, "kitchen-1", Spec.closed(RESTAURANT, null, ""))))
                .andExpect(status().isUnauthorized());
        mvc.perform(post(TestKitchenCredentials.COMMAND).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isUnauthorized());
        assertEquals("AVAILABLE/0", jdbc.queryForObject(
                "SELECT status || '/' || version FROM product_availability WHERE product_id = ?", String.class, product));
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM product_availability_commands", Integer.class));
    }
}
