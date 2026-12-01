package com.restofy.menu.infrastructure.security;

import com.restofy.menu.support.TestKitchenCredentials;
import com.restofy.menu.support.TestKitchenCredentials.Spec;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.http.HttpHeaders;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.security.KeyPair;
import java.time.Clock;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Fail-closed when the one-time register cannot be written: the command is NOT passed on (an unrecorded credential could be
 * replayed), the answer is a 503 without a definitive code (Kitchen reads it as an unknown outcome and signs a new request),
 * and neither the credential nor the database message is echoed.
 */
class KitchenCallerFilterReplayFailureTests {

    private static final KeyPair KEY = TestKitchenCredentials.newKey();
    private static final UUID RESTAURANT = UUID.fromString("aaaaaaaa-0000-0000-0000-000000000001");
    private static final KitchenCallerSettings SETTINGS = KitchenCallerSettings.parse(
            "{\"kitchen-1\":\"" + TestKitchenCredentials.publicKey(KEY) + "\"}", "{\"kitchen-1\":[\"" + RESTAURANT + "\"]}");

    private static MockHttpServletRequest command(byte[] body) {
        var request = new MockHttpServletRequest("POST", TestKitchenCredentials.COMMAND);
        request.setContent(body);
        request.setContentType("application/json");
        request.addHeader(HttpHeaders.AUTHORIZATION, TestKitchenCredentials.authorization(KEY, "kitchen-1",
                Spec.command(RESTAURANT, UUID.randomUUID(), body)));
        return request;
    }

    @Test
    void anUnavailableRegisterRefusesTheCommandWith503AndNeverPassesItOn() throws Exception {
        KitchenCredentialReplayGuard broken = new KitchenCredentialReplayGuard(null) {
            @Override
            boolean firstUse(String keyId, UUID jti, Instant acceptableUntil) {
                throw new DataAccessResourceFailureException("connection refused to db-secret-host");
            }
        };
        var filter = new KitchenCallerFilter(SETTINGS, broken, Clock.systemUTC());
        var response = new MockHttpServletResponse();
        AtomicInteger passedOn = new AtomicInteger();
        var request = command("{}".getBytes());
        filter.doFilter(request, response, new MockFilterChain() {
            @Override
            public void doFilter(jakarta.servlet.ServletRequest req, jakarta.servlet.ServletResponse res) {
                passedOn.incrementAndGet();
            }
        });

        assertEquals(0, passedOn.get());
        assertEquals(503, response.getStatus());
        String body = response.getContentAsString();
        assertTrue(body.contains("CALLER_CHECK_UNAVAILABLE"), body);
        assertFalse(body.contains("CALLER_REFUSED") || body.contains("db-secret-host"), body);
        assertFalse(body.contains(request.getHeader(HttpHeaders.AUTHORIZATION).substring("Service ".length())));
    }

    @Test
    void aSecondUseReportedByTheRegisterIs401CallerRefused() throws Exception {
        KitchenCredentialReplayGuard alwaysUsed = new KitchenCredentialReplayGuard(null) {
            @Override
            boolean firstUse(String keyId, UUID jti, Instant acceptableUntil) {
                return false;
            }
        };
        var filter = new KitchenCallerFilter(SETTINGS, alwaysUsed, Clock.systemUTC());
        var response = new MockHttpServletResponse();
        AtomicInteger passedOn = new AtomicInteger();
        filter.doFilter(command("{}".getBytes()), response, new MockFilterChain() {
            @Override
            public void doFilter(jakarta.servlet.ServletRequest req, jakarta.servlet.ServletResponse res) {
                passedOn.incrementAndGet();
            }
        });
        assertEquals(0, passedOn.get());
        assertEquals(401, response.getStatus());
        assertTrue(response.getContentAsString().contains("CALLER_REFUSED"));
    }
}
