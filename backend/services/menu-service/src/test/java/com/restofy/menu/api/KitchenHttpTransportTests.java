package com.restofy.menu.api;

import com.restofy.menu.support.PublicMenuFixture;
import com.restofy.menu.support.TestKitchenCredentials;
import com.restofy.menu.support.TestKitchenCredentials.Spec;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.io.ByteArrayInputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.util.UUID;

import static com.restofy.menu.support.TestKitchenCredentials.commandBody;
import static org.junit.jupiter.api.Assertions.*;

/**
 * The same endpoints over a real HTTP connection (embedded server, real PostgreSQL), where a body can arrive chunked, with
 * no Content-Length. The bounded body read must hold for both framings and must not depend on the declared length.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class KitchenHttpTransportTests {

    private static final UUID ALPHA = UUID.fromString("aaaaaaaa-0000-0000-0000-000000000001");
    private static final UUID STAFF = UUID.fromString("dddddddd-0000-0000-0000-000000000004");
    private static final KeyPair KEY = TestKitchenCredentials.newKey();

    @DynamicPropertySource
    static void identity(DynamicPropertyRegistry registry) {
        registry.add("restofy.menu.kitchen.caller-public-keys", () -> "{\"kitchen-1\":\"" + TestKitchenCredentials.publicKey(KEY) + "\"}");
        registry.add("restofy.menu.kitchen.caller-restaurants", () -> "{\"kitchen-1\":[\"" + ALPHA + "\"]}");
    }

    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;

    private final HttpClient client = HttpClient.newHttpClient();
    private PublicMenuFixture fixture;
    private UUID product;

    @BeforeEach
    void data() {
        fixture = new PublicMenuFixture(jdbc);
        product = fixture.visible(ALPHA, fixture.root(ALPHA, "Main"), "Pide");
    }

    @AfterEach
    void clean() {
        jdbc.update("DELETE FROM product_availability_history");
        jdbc.update("DELETE FROM product_availability_commands");
        fixture.clean();
    }

    private HttpResponse<String> send(HttpRequest.BodyPublisher publisher, String authorization) throws Exception {
        return client.send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + TestKitchenCredentials.COMMAND))
                .header("Authorization", authorization).header("Content-Type", "application/json").POST(publisher).build(),
                HttpResponse.BodyHandlers.ofString());
    }

    private String state() {
        return jdbc.queryForObject("SELECT status || '/' || version FROM product_availability WHERE product_id = ?", String.class, product);
    }

    @Test
    void aChunkedBodyWithoutContentLengthIsVerifiedAndApplied() throws Exception {
        byte[] body = commandBody(UUID.randomUUID(), product, "OUT_OF_STOCK", "SOLD_OUT", null);
        String authorization = TestKitchenCredentials.authorization(KEY, "kitchen-1", Spec.command(ALPHA, STAFF, body));
        // ofInputStream has no known length: the JDK client sends it with Transfer-Encoding: chunked.
        var response = send(HttpRequest.BodyPublishers.ofInputStream(() -> new ByteArrayInputStream(body)), authorization);
        assertEquals(200, response.statusCode(), response.body());
        assertTrue(response.body().contains("\"outcome\":\"APPLIED\""), response.body());
        assertEquals("OUT_OF_STOCK/1", state());
    }

    @Test
    void aContentLengthBodyIsAppliedTheSameWay() throws Exception {
        byte[] body = commandBody(UUID.randomUUID(), product, "TEMPORARILY_CLOSED", "MAINTENANCE", null);
        var response = send(HttpRequest.BodyPublishers.ofByteArray(body),
                TestKitchenCredentials.authorization(KEY, "kitchen-1", Spec.command(ALPHA, STAFF, body)));
        assertEquals(200, response.statusCode(), response.body());
        assertEquals("TEMPORARILY_CLOSED/1", state());
    }

    @Test
    void aChunkedBodyThatDiffersFromTheSignedOneIs403() throws Exception {
        byte[] signed = commandBody(UUID.randomUUID(), product, "OUT_OF_STOCK", "SOLD_OUT", null);
        byte[] sent = commandBody(UUID.randomUUID(), product, "TEMPORARILY_CLOSED", "SOLD_OUT", null);
        var response = send(HttpRequest.BodyPublishers.ofInputStream(() -> new ByteArrayInputStream(sent)),
                TestKitchenCredentials.authorization(KEY, "kitchen-1", Spec.command(ALPHA, STAFF, signed)));
        assertEquals(403, response.statusCode());
        assertEquals("AVAILABLE/0", state());
    }

    @Test
    void anOversizedChunkedBodyIsStoppedAt413WithoutBeingReadToTheEnd() throws Exception {
        byte[] body = ("{\"reasonText\":\"" + "x".repeat(2_000_000) + "\"}").getBytes(StandardCharsets.UTF_8);
        var response = send(HttpRequest.BodyPublishers.ofInputStream(() -> new ByteArrayInputStream(body)),
                TestKitchenCredentials.authorization(KEY, "kitchen-1", Spec.command(ALPHA, STAFF, body)));
        assertEquals(413, response.statusCode());
        assertTrue(response.body().contains("REQUEST_TOO_LARGE"), response.body());
        assertEquals("AVAILABLE/0", state());
    }

    @Test
    void aChunkedBodyIsStillRefusedWithoutACredential() throws Exception {
        byte[] body = commandBody(UUID.randomUUID(), product, "OUT_OF_STOCK", "SOLD_OUT", null);
        var response = send(HttpRequest.BodyPublishers.ofInputStream(() -> new ByteArrayInputStream(body)), "Service x.y.z");
        assertEquals(401, response.statusCode());
        assertEquals("AVAILABLE/0", state());
    }

    @Test
    void theClosedListWorksOverRealHttpWithItsSignedQuery() throws Exception {
        byte[] body = commandBody(UUID.randomUUID(), product, "OUT_OF_STOCK", "SOLD_OUT", null);
        assertEquals(200, send(HttpRequest.BodyPublishers.ofByteArray(body),
                TestKitchenCredentials.authorization(KEY, "kitchen-1", Spec.command(ALPHA, STAFF, body))).statusCode());
        String query = "status=OUT_OF_STOCK&page=0&size=20";
        var list = client.send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + TestKitchenCredentials.CLOSED + "?" + query))
                .header("Authorization", TestKitchenCredentials.authorization(KEY, "kitchen-1", Spec.closed(ALPHA, STAFF, query))).GET()
                .build(), HttpResponse.BodyHandlers.ofString());
        assertEquals(200, list.statusCode(), list.body());
        assertTrue(list.body().contains(product.toString()), list.body());
        assertTrue(list.body().contains("\"totalElements\":1"), list.body());
    }
}
