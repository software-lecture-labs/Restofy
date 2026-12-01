package com.restofy.menu.api;

import java.time.Duration;
import com.restofy.menu.support.TestWaits;
import com.restofy.menu.application.security.GuestSessionVerification;
import com.restofy.menu.support.PublicMenuFixture;
import com.restofy.menu.support.ScriptedGuestSessionVerifier;
import com.restofy.menu.support.TestGuestSessionConfiguration;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/**
 * PR #56 review: the customer budget is also kept per CLIENT, so one client cannot push every customer of its restaurant to
 * 429. The client is the guest session QR verified (the real cookie, interceptor and resolver; only QR's answer is
 * scripted), never a header. Small limits: 3 per guest, 7 per restaurant, one-hour windows.
 */
@SpringBootTest(properties = {
        "spring.datasource.hikari.maximum-pool-size=3",
        "restofy.menu.rate-limit.public-guest.max-requests=3", "restofy.menu.rate-limit.public-guest.window-seconds=3600",
        "restofy.menu.rate-limit.public-restaurant.max-requests=7", "restofy.menu.rate-limit.public-restaurant.window-seconds=3600"})
@AutoConfigureMockMvc
@Import(TestGuestSessionConfiguration.class)
class RateLimitGuestApiTests {

    private static final UUID ALPHA = UUID.fromString("aaaaaaaa-0000-0000-0000-000000000001");
    private static final UUID BETA = UUID.fromString("bbbbbbbb-0000-0000-0000-000000000002");
    private static final String[] ALPHA_GUESTS = {"A".repeat(43), "B".repeat(43), "C".repeat(43), "D".repeat(43)};
    private static final String BETA_GUEST = "E".repeat(43);

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired ScriptedGuestSessionVerifier qr;

    private PublicMenuFixture fixture;

    @BeforeEach
    void data() {
        qr.reset();
        for (String guest : ALPHA_GUESTS) {
            qr.answer(guest, new GuestSessionVerification.Verified(ALPHA));
        }
        qr.answer(BETA_GUEST, new GuestSessionVerification.Verified(BETA));
        fixture = new PublicMenuFixture(jdbc);
        fixture.visible(ALPHA, fixture.root(ALPHA, "Mains"), "Pide");
        TestWaits.until("a window with at least 30 seconds left", Duration.ofSeconds(60), () -> jdbc.queryForObject(
                "SELECT 3600 - mod(floor(extract(epoch FROM clock_timestamp()))::bigint, 3600)", Long.class) >= 30);
        jdbc.update("DELETE FROM api_rate_limit_windows");
    }

    @AfterEach
    void clean() {
        jdbc.update("DELETE FROM api_rate_limit_windows");
        fixture.clean();
    }

    private int status(MockHttpServletRequestBuilder request) throws Exception {
        return mvc.perform(request).andReturn().getResponse().getStatus();
    }

    private int asGuest(String guest, UUID restaurant) throws Exception {
        return status(get("/api/v1/menu/public/restaurants/" + restaurant + "/categories").cookie(new Cookie("restofy_guest", guest)));
    }

    private long count(String scope, String subjectPrefix) {
        return jdbc.queryForObject("SELECT coalesce(sum(request_count), 0) FROM api_rate_limit_windows WHERE scope = ? AND subject LIKE ?",
                Long.class, scope, subjectPrefix + "%");
    }

    @Test
    void oneClientOverItsBudgetDoesNotBlockTheOtherCustomersOfItsRestaurant() throws Exception {
        for (int i = 0; i < 3; i++) {
            assertEquals(200, asGuest(ALPHA_GUESTS[0], ALPHA));
        }
        for (int i = 0; i < 10; i++) {
            assertEquals(429, asGuest(ALPHA_GUESTS[0], ALPHA), "the noisy client is limited");
        }
        assertEquals(200, asGuest(ALPHA_GUESTS[1], ALPHA), "another customer of the same restaurant is still served");
        assertEquals(200, asGuest(ALPHA_GUESTS[2], ALPHA));
        // The noisy client's refused requests never reached the restaurant's budget.
        assertEquals(5, count("PUBLIC_RESTAURANT", "restaurant:" + ALPHA));
    }

    @Test
    void theRestaurantsSharedCapStillHolds() throws Exception {
        int served = 0;
        for (String guest : ALPHA_GUESTS) {
            for (int i = 0; i < 3; i++) {
                served += asGuest(guest, ALPHA) == 200 ? 1 : 0;
            }
        }
        assertEquals(7, served, "four guests with 3 each are still capped by the restaurant's 7");
        assertEquals(200, asGuest(BETA_GUEST, BETA), "another restaurant is never affected");
    }

    @Test
    void theClientKeyIsAOneWayFingerprintNeverTheCredential() throws Exception {
        assertEquals(200, asGuest(ALPHA_GUESTS[0], ALPHA));
        List<String> subjects = jdbc.queryForList("SELECT subject FROM api_rate_limit_windows WHERE scope = 'PUBLIC_GUEST'", String.class);
        assertEquals(1, subjects.size());
        assertTrue(subjects.getFirst().matches("guest:[0-9a-f]{64}"), subjects.getFirst());
        for (String guest : ALPHA_GUESTS) {
            assertFalse(jdbc.queryForList("SELECT scope || subject FROM api_rate_limit_windows", String.class).stream()
                    .anyMatch(row -> row.contains(guest)), "the guest credential is never stored");
        }
    }

    @Test
    void forgedClientHeadersNeitherEscapeNorShareABudget() throws Exception {
        for (int i = 0; i < 3; i++) {
            assertEquals(200, asGuest(ALPHA_GUESTS[0], ALPHA));
        }
        // New "identities" in headers change nothing: the budget is the verified guest's.
        for (String[] header : new String[][] {{"X-Forwarded-For", "203.0.113.9"}, {"X-Real-IP", "203.0.113.10"},
                {"Forwarded", "for=203.0.113.11"}, {"X-Guest-Id", UUID.randomUUID().toString()}}) {
            assertEquals(429, status(get("/api/v1/menu/public/restaurants/" + ALPHA + "/categories")
                    .cookie(new Cookie("restofy_guest", ALPHA_GUESTS[0])).header(header[0], header[1])), header[0]);
        }
    }

    @Test
    void aSessionQrDidNotVerifyNeverReachesTheGuestOrRestaurantBudgets() throws Exception {
        String unknown = "Z".repeat(43);
        for (int i = 0; i < 5; i++) {
            asGuest(unknown, ALPHA);
        }
        assertEquals(0, count("PUBLIC_GUEST", ""));
        assertEquals(0, count("PUBLIC_RESTAURANT", ""));
        assertTrue(count("PUBLIC_UNVERIFIED", "peer:") >= 1, "it is counted on the unverified budget instead");
    }
}
