package com.restofy.menu.api;

import com.restofy.menu.support.PublicMenuFixture;
import com.restofy.menu.support.TestKitchenCredentials;
import com.restofy.menu.support.TestKitchenCredentials.Spec;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import java.security.KeyPair;
import java.util.UUID;
import java.util.function.Consumer;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * The real Menu application and PostgreSQL with the Kitchen identity configured the way production configures it: two
 * trusted keys, only {@code kitchen-1} authorized, and only for restaurant ALPHA. {@code stranger} is signed with a key Menu
 * does not know. The signer in these tests is {@link TestKitchenCredentials}, written independently of the production filter.
 */
@SpringBootTest
@AutoConfigureMockMvc
abstract class AbstractKitchenEndpointTest {

    static final UUID ALPHA = UUID.fromString("aaaaaaaa-0000-0000-0000-000000000001");
    static final UUID BETA = UUID.fromString("bbbbbbbb-0000-0000-0000-000000000002");
    static final UUID STAFF = UUID.fromString("dddddddd-0000-0000-0000-000000000004");
    static final String KID = "kitchen-1";
    static final String UNLISTED_KID = "kitchen-no-restaurants";
    static final KeyPair KITCHEN = TestKitchenCredentials.newKey();
    static final KeyPair UNLISTED = TestKitchenCredentials.newKey();
    static final KeyPair STRANGER = TestKitchenCredentials.newKey();

    @DynamicPropertySource
    static void kitchenIdentity(DynamicPropertyRegistry registry) {
        registry.add("restofy.menu.kitchen.caller-public-keys", () -> "{\"" + KID + "\":\"" + TestKitchenCredentials.publicKey(KITCHEN)
                + "\",\"" + UNLISTED_KID + "\":\"" + TestKitchenCredentials.publicKey(UNLISTED) + "\"}");
        registry.add("restofy.menu.kitchen.caller-restaurants", () -> "{\"" + KID + "\":[\"" + ALPHA + "\"]}");
    }

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;

    PublicMenuFixture fixture;
    UUID category;
    UUID product;

    @BeforeEach
    void data() {
        fixture = new PublicMenuFixture(jdbc);
        category = fixture.root(ALPHA, "Main");
        product = fixture.visible(ALPHA, category, "Pide");
    }

    @AfterEach
    void clean() {
        jdbc.update("DELETE FROM product_availability_history");
        jdbc.update("DELETE FROM product_availability_commands");
        jdbc.update("DELETE FROM kitchen_used_credentials");
        fixture.clean();
    }

    /** A correctly signed command from the real Kitchen key. */
    ResultActions command(byte[] body) throws Exception {
        return command(body, Spec.command(ALPHA, STAFF, body), c -> { });
    }

    ResultActions command(byte[] body, Spec spec, Consumer<java.util.Map<String, Object>> tweak) throws Exception {
        String authorization = TestKitchenCredentials.authorization(KITCHEN, KID, spec, java.time.Instant.now(), tweak);
        return commandWith(authorization, body);
    }

    ResultActions commandWith(String authorization, byte[] body) throws Exception {
        return mvc.perform(post(TestKitchenCredentials.COMMAND).header(HttpHeaders.AUTHORIZATION, authorization)
                .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    ResultActions closedProducts(String query) throws Exception {
        Spec spec = Spec.closed(ALPHA, null, query);
        return closedProductsWith(TestKitchenCredentials.authorization(KITCHEN, KID, spec), query);
    }

    ResultActions closedProductsWith(String authorization, String query) throws Exception {
        String url = query == null || query.isEmpty() ? TestKitchenCredentials.CLOSED : TestKitchenCredentials.CLOSED + "?" + query;
        return mvc.perform(get(url).header(HttpHeaders.AUTHORIZATION, authorization));
    }

    String state(UUID productId) {
        return jdbc.queryForObject("SELECT status || '/' || version FROM product_availability WHERE product_id = ?", String.class, productId);
    }

    int count(String table) {
        return jdbc.queryForObject("SELECT count(*) FROM " + table, Integer.class);
    }
}
