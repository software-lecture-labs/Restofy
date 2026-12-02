package com.restofy.order.infrastructure.client;

import com.restofy.order.infrastructure.config.KitchenRestaurantScope;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.net.URI;
import java.time.Clock;
import java.time.Duration;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.Set;
import java.util.UUID;

@Component
@Profile("order-kitchen")
public class KitchenEventsHttpClient {

    private static final String TARGET = "/api/v1/internal/kitchen/order-events";
    private static final int MAX_BODY_BYTES = 256 * 1024;
    private static final long MAX_RETRY_AFTER_SECONDS = 3600;
    private static final String RATE_LIMIT_STATE_HEADER = "X-Restofy-Rate-Limit";

    private final RestClient http;
    private final Clock clock;
    private final URI endpoint;
    private final OrderServiceRequestSigner signer;
    private final Set<UUID> restaurants;

    public record DeliveryResponse(int status, Duration retryAfter, boolean rateLimitUnavailable) {
    }

    KitchenEventsHttpClient(RestClient.Builder client, Clock clock, KitchenRestaurantScope scope,
                            @Value("${KITCHEN_SERVICE_URL:}") String base,
                            @Value("${ORDER_KITCHEN_CALLER_KEY_ID:}") String keyId,
                            @Value("${ORDER_KITCHEN_CALLER_PRIVATE_KEY:}") String privateKey) {
        this.http = client.build();
        this.clock = clock;
        this.endpoint = QrSessionHttpAdapter.httpsOrigin(base, "KITCHEN_SERVICE_URL", "order-kitchen").resolve(TARGET);
        this.signer = new OrderServiceRequestSigner(clock, keyId, privateKey, "ORDER_KITCHEN_CALLER",
                "restofy-kitchen", "kitchen:order-events");
        this.restaurants = Set.copyOf(scope.restaurants());
    }

    public DeliveryResponse send(UUID restaurantId, byte[] body) {
        if (!restaurants.contains(restaurantId) || body.length == 0 || body.length > MAX_BODY_BYTES) {
            return new DeliveryResponse(400, null, false);
        }
        return http.post().uri(endpoint).contentType(MediaType.APPLICATION_JSON)
                .header(HttpHeaders.AUTHORIZATION, signer.authorization(restaurantId, HttpMethod.POST, TARGET, body))
                .body(body).exchange((request, response) -> {
                    int status = response.getStatusCode().value();
                    boolean unavailable = status == 503 && "unavailable".equals(
                            response.getHeaders().getFirst(RATE_LIMIT_STATE_HEADER));
                    return new DeliveryResponse(status, status == 429 || unavailable
                            ? retryAfter(response.getHeaders().getFirst(HttpHeaders.RETRY_AFTER)) : null, unavailable);
                });
    }

    private Duration retryAfter(String header) {
        if (header == null || header.length() > 64) {
            return null;
        }
        try {
            long seconds = Long.parseLong(header.trim());
            return seconds > 0 ? Duration.ofSeconds(Math.min(seconds, MAX_RETRY_AFTER_SECONDS)) : null;
        } catch (NumberFormatException _) {
            try {
                long millis = Duration.between(clock.instant(),
                        ZonedDateTime.parse(header, DateTimeFormatter.RFC_1123_DATE_TIME).toInstant()).toMillis();
                if (millis <= 0) {
                    return null;
                }
                long seconds = (millis - 1) / 1000 + 1;
                return Duration.ofSeconds(Math.min(seconds, MAX_RETRY_AFTER_SECONDS));
            } catch (DateTimeParseException _) {
                return null;
            }
        }
    }
}
