package com.restofy.order.infrastructure.client;

import com.restofy.order.infrastructure.config.KitchenRestaurantScope;
import io.jsonwebtoken.Jwts;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpMethod;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.Base64;
import java.util.HexFormat;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withNoContent;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;

class KitchenEventsHttpClientTests {

    private static final String TARGET = "/api/v1/internal/kitchen/order-events";
    private static final UUID RESTAURANT = UUID.randomUUID();
    private static final KeyPair KEY = Jwts.SIG.RS256.keyPair().build();
    private static final String PRIVATE_KEY = Base64.getEncoder().encodeToString(KEY.getPrivate().getEncoded());

    @Test
    void signsTheExactBytesForTheConfiguredKitchenOriginAndTenant() throws Exception {
        var builder = RestClient.builder();
        var peer = MockRestServiceServer.bindTo(builder).build();
        byte[] body = "{\"eventType\":\"OrderAccepted\",\"productName\":\"Soğan\"}"
                .getBytes(StandardCharsets.UTF_8);
        String digest = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(body));
        peer.expect(requestTo("https://kitchen.example" + TARGET))
                .andExpect(method(HttpMethod.POST)).andExpect(content().bytes(body))
                .andExpect(request -> {
                    String header = request.getHeaders().getFirst("Authorization");
                    var jwt = Jwts.parser().verifyWith(KEY.getPublic()).requireAudience("restofy-kitchen").build()
                            .parseSignedClaims(header.substring("Service ".length()));
                    assertEquals("kitchen-key", jwt.getHeader().getKeyId());
                    var claims = jwt.getPayload();
                    assertEquals("restofy-order", claims.getIssuer());
                    assertEquals("order-service", claims.getSubject());
                    assertEquals("kitchen:order-events", claims.get("scope"));
                    assertEquals(RESTAURANT.toString(), claims.get("restaurant_id"));
                    assertEquals("POST", claims.get("method"));
                    assertEquals(TARGET, claims.get("target"));
                    assertEquals(digest, claims.get("body_sha256"));
                }).andRespond(withNoContent());

        var client = client(builder, "https://kitchen.example");
        assertEquals(400, client.send(UUID.randomUUID(), body).status());
        assertEquals(204, client.send(RESTAURANT, body).status());
        peer.verify();
    }

    @Test
    void requiresAnHttpsOrigin() {
        var builder = RestClient.builder();
        assertThrows(IllegalStateException.class, () -> client(builder, "http://kitchen.example"));
        assertThrows(IllegalStateException.class, () -> client(builder, "https://kitchen.example/path"));
    }

    @Test
    void readsBoundedRetryAfterOnlyForRateLimitResponses() {
        var builder = RestClient.builder();
        var peer = MockRestServiceServer.bindTo(builder).build();
        String target = "https://kitchen.example" + TARGET;
        String date = DateTimeFormatter.RFC_1123_DATE_TIME.format(
                Instant.parse("2026-12-02T10:01:00Z").atZone(ZoneOffset.UTC));
        peer.expect(requestTo(target)).andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS)
                .header("Retry-After", "17"));
        peer.expect(requestTo(target)).andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS)
                .header("Retry-After", date));
        peer.expect(requestTo(target)).andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS)
                .header("Retry-After", "invalid"));
        peer.expect(requestTo(target)).andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS));
        peer.expect(requestTo(target)).andRespond(withStatus(HttpStatus.SERVICE_UNAVAILABLE)
                .header("X-Restofy-Rate-Limit", "unavailable").header("Retry-After", "2"));
        peer.expect(requestTo(target)).andRespond(withStatus(HttpStatus.SERVICE_UNAVAILABLE)
                .header("Retry-After", "2"));
        var client = new KitchenEventsHttpClient(builder,
                Clock.fixed(Instant.parse("2026-12-02T10:00:00Z"), ZoneOffset.UTC),
                new KitchenRestaurantScope(RESTAURANT.toString()), "https://kitchen.example", "kitchen-key", PRIVATE_KEY);
        byte[] body = "{}".getBytes(StandardCharsets.UTF_8);

        assertEquals(Duration.ofSeconds(17), client.send(RESTAURANT, body).retryAfter());
        assertEquals(Duration.ofSeconds(60), client.send(RESTAURANT, body).retryAfter());
        assertNull(client.send(RESTAURANT, body).retryAfter());
        assertNull(client.send(RESTAURANT, body).retryAfter());
        var unavailable = client.send(RESTAURANT, body);
        assertEquals(503, unavailable.status());
        assertEquals(Duration.ofSeconds(2), unavailable.retryAfter());
        assertEquals(true, unavailable.rateLimitUnavailable());
        var ordinary = client.send(RESTAURANT, body);
        assertEquals(503, ordinary.status());
        assertEquals(false, ordinary.rateLimitUnavailable());
        assertNull(ordinary.retryAfter());
        peer.verify();
    }

    private static KitchenEventsHttpClient client(RestClient.Builder builder, String origin) {
        return new KitchenEventsHttpClient(builder, Clock.systemUTC(), new KitchenRestaurantScope(RESTAURANT.toString()),
                origin, "kitchen-key", PRIVATE_KEY);
    }
}
