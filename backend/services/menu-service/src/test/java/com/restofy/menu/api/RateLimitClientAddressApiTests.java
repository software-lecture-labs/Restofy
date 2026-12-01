package com.restofy.menu.api;

import java.time.Duration;
import com.restofy.menu.support.TestWaits;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/**
 * The per-client-address budget of unverified requests behind the Gateway (PR #56 review): with the Gateway configured as
 * the trusted proxy, clients behind it get their own budgets; a direct connection cannot pick a budget by forging
 * X-Forwarded-For. Production wiring otherwise (nothing verifies a restaurant, so every customer request is unverified).
 */
@SpringBootTest(properties = {
        "spring.datasource.hikari.maximum-pool-size=3",
        "restofy.menu.proxy.trusted-cidrs=10.213.0.10/32",
        "restofy.menu.rate-limit.public-unverified.max-requests=2", "restofy.menu.rate-limit.public-unverified.window-seconds=3600"})
@AutoConfigureMockMvc
class RateLimitClientAddressApiTests {

    private static final String GATEWAY = "10.213.0.10";
    private static final String PATH = "/api/v1/menu/public/restaurants/" + UUID.randomUUID() + "/categories";

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;

    @BeforeEach
    @AfterEach
    void empty() {
        TestWaits.until("a window with at least 30 seconds left", Duration.ofSeconds(60), () -> jdbc.queryForObject(
                "SELECT 3600 - mod(floor(extract(epoch FROM clock_timestamp()))::bigint, 3600)", Long.class) >= 30);
        jdbc.update("DELETE FROM api_rate_limit_windows");
    }

    private int via(String peer, String forwardedFor) throws Exception {
        return mvc.perform(get(PATH).with(request -> {
            request.setRemoteAddr(peer);
            if (forwardedFor != null) {
                request.addHeader("X-Forwarded-For", forwardedFor);
            }
            return request;
        })).andReturn().getResponse().getStatus();
    }

    @Test
    void clientsBehindTheGatewayHaveTheirOwnBudgets() throws Exception {
        assertEquals(404, via(GATEWAY, "198.51.100.1"));
        assertEquals(404, via(GATEWAY, "198.51.100.1"));
        assertEquals(429, via(GATEWAY, "198.51.100.1"), "this client's budget is spent");
        assertEquals(404, via(GATEWAY, "198.51.100.2"), "another client behind the same Gateway is not affected");
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM api_rate_limit_windows WHERE subject = 'peer:198.51.100.2'",
                Integer.class));
    }

    @Test
    void aDirectConnectionCannotEscapeItsBudgetWithAForgedHeader() throws Exception {
        String direct = "10.213.0.77";
        assertEquals(404, via(direct, "198.51.100.10"));
        assertEquals(404, via(direct, "198.51.100.11"));
        assertEquals(429, via(direct, "198.51.100.12"), "the header is not believed from a peer that is not the Gateway");
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM api_rate_limit_windows WHERE subject LIKE 'peer:198.51.100.%'",
                Integer.class));
    }

    @Test
    void aClientCannotPrependAddressesToChooseAnotherClientsBudget() throws Exception {
        assertEquals(404, via(GATEWAY, "198.51.100.20"));
        assertEquals(404, via(GATEWAY, "198.51.100.20"));
        // The Gateway appends the real address on the right; anything the client put on the left is ignored.
        assertEquals(429, via(GATEWAY, "198.51.100.99, 198.51.100.20"));
    }
}
