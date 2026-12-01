package com.restofy.menu.api;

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
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import java.security.KeyPair;
import java.util.UUID;

import static com.restofy.menu.support.TestKitchenCredentials.commandBody;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** A trusted key whose restaurants are not configured at all acts for no restaurant: a perfect credential is 403. */
@SpringBootTest
@AutoConfigureMockMvc
class KitchenKeysWithoutRestaurantsApiTests {

    private static final UUID RESTAURANT = UUID.fromString("aaaaaaaa-0000-0000-0000-000000000001");
    private static final UUID STAFF = UUID.fromString("dddddddd-0000-0000-0000-000000000004");
    private static final KeyPair KEY = TestKitchenCredentials.newKey();

    @DynamicPropertySource
    static void keysOnly(DynamicPropertyRegistry registry) {
        registry.add("restofy.menu.kitchen.caller-public-keys", () -> "{\"kitchen-1\":\"" + TestKitchenCredentials.publicKey(KEY) + "\"}");
    }

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;

    private PublicMenuFixture fixture;

    @AfterEach
    void clean() {
        jdbc.update("DELETE FROM product_availability_commands");
        if (fixture != null) {
            fixture.clean();
        }
    }

    @Test
    void aPerfectCredentialForAnyRestaurantIs403() throws Exception {
        fixture = new PublicMenuFixture(jdbc);
        UUID product = fixture.visible(RESTAURANT, fixture.root(RESTAURANT, "Main"), "Pide");
        byte[] body = commandBody(UUID.randomUUID(), product, "OUT_OF_STOCK", "SOLD_OUT", null);
        mvc.perform(post(TestKitchenCredentials.COMMAND).header(HttpHeaders.AUTHORIZATION,
                        TestKitchenCredentials.authorization(KEY, "kitchen-1", Spec.command(RESTAURANT, STAFF, body)))
                .contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("CALLER_REFUSED"));
        mvc.perform(get(TestKitchenCredentials.CLOSED).header(HttpHeaders.AUTHORIZATION,
                        TestKitchenCredentials.authorization(KEY, "kitchen-1", Spec.closed(RESTAURANT, null, ""))))
                .andExpect(status().isForbidden());
        assertEquals("AVAILABLE/0", jdbc.queryForObject(
                "SELECT status || '/' || version FROM product_availability WHERE product_id = ?", String.class, product));
    }
}
