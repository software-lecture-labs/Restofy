package com.restofy.menu.api;

import com.restofy.menu.support.TestKitchenCredentials;
import com.restofy.menu.support.TestKitchenCredentials.Spec;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static com.restofy.menu.support.TestKitchenCredentials.commandBody;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * PR #50 review (critical): a signed command request can be used only once. Without this, the exact scenario below applied a
 * command that had been refused, although Kitchen treats every refusal as final. Real PostgreSQL, real security chain.
 */
class KitchenCredentialReplayApiTests extends AbstractKitchenEndpointTest {

    @org.junit.jupiter.api.BeforeEach
    void startWithAnEmptyRegister() {
        // Other classes share this database; each test here counts only its own credentials.
        jdbc.update("DELETE FROM kitchen_used_credentials");
    }

    private int used() {
        return count("kitchen_used_credentials");
    }

    @Test
    void aRefusedCommandCannotBeAppliedLaterByReplayingTheSameSignedRequest() throws Exception {
        // 1. expectedVersion=1 while the product is at version 0: VERSION_CONFLICT, nothing recorded for the command.
        byte[] stale = commandBody(UUID.randomUUID(), product, "OUT_OF_STOCK", "SOLD_OUT", 1L);
        String authorization = TestKitchenCredentials.authorization(KITCHEN, KID, Spec.command(ALPHA, STAFF, stale));
        commandWith(authorization, stale).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("VERSION_CONFLICT"));
        assertEquals("AVAILABLE/0", state(product));

        // 2. Another command moves the product to version 1, so expectedVersion=1 would now match.
        command(commandBody(UUID.randomUUID(), product, "TEMPORARILY_CLOSED", "MAINTENANCE", null)).andExpect(status().isOk());
        assertEquals("TEMPORARILY_CLOSED/1", state(product));

        // 3. The SAME Authorization and body again, inside the credential's lifetime: refused, nothing applied.
        commandWith(authorization, stale).andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("CALLER_REFUSED"));
        assertEquals("TEMPORARILY_CLOSED/1", state(product));
        assertEquals(1, count("product_availability_commands"));
        assertEquals(1, count("product_availability_history"));
    }

    @Test
    void aSuccessfulRequestCannotBeReplayedEitherButANewlySignedRetryGetsTheReceipt() throws Exception {
        UUID commandId = UUID.randomUUID();
        byte[] body = commandBody(commandId, product, "OUT_OF_STOCK", "SOLD_OUT", null);
        String authorization = TestKitchenCredentials.authorization(KITCHEN, KID, Spec.command(ALPHA, STAFF, body));
        commandWith(authorization, body).andExpect(status().isOk()).andExpect(jsonPath("$.replayed").value(false));

        commandWith(authorization, body).andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("CALLER_REFUSED"));

        // Kitchen's normal retry signs a NEW request for the same commandId: it still gets the first receipt.
        command(body).andExpect(status().isOk()).andExpect(jsonPath("$.replayed").value(true))
                .andExpect(jsonPath("$.outcome").value("APPLIED")).andExpect(jsonPath("$.version").value(1));
        assertEquals("OUT_OF_STOCK/1", state(product));
        assertEquals(1, count("product_availability_history"));
    }

    @Test
    void theCredentialIsUsedUpEvenWhenTheCommandIsInvalidOrTheProductUnknown() throws Exception {
        byte[] invalid = commandBody(UUID.randomUUID(), product, "OUT_OF_STOCK", null, null);
        String first = TestKitchenCredentials.authorization(KITCHEN, KID, Spec.command(ALPHA, STAFF, invalid));
        commandWith(first, invalid).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_COMMAND"));
        commandWith(first, invalid).andExpect(status().isUnauthorized());

        byte[] unknown = commandBody(UUID.randomUUID(), UUID.randomUUID(), "OUT_OF_STOCK", "SOLD_OUT", null);
        String second = TestKitchenCredentials.authorization(KITCHEN, KID, Spec.command(ALPHA, STAFF, unknown));
        commandWith(second, unknown).andExpect(status().isNotFound());
        commandWith(second, unknown).andExpect(status().isUnauthorized());
        assertEquals(2, used());
    }

    @Test
    void aRequestRefusedBeforeItsCredentialIsAcceptedDoesNotUseAnythingUp() throws Exception {
        byte[] signed = commandBody(UUID.randomUUID(), product, "OUT_OF_STOCK", "SOLD_OUT", null);
        byte[] other = commandBody(UUID.randomUUID(), product, "TEMPORARILY_CLOSED", "SOLD_OUT", null);
        String authorization = TestKitchenCredentials.authorization(KITCHEN, KID, Spec.command(ALPHA, STAFF, signed));
        // A body that does not match the signature is 403 and records nothing: a third party cannot burn Kitchen's credential.
        commandWith(authorization, other).andExpect(status().isForbidden());
        commandWith(TestKitchenCredentials.authorization(STRANGER, KID, Spec.command(ALPHA, STAFF, signed)), signed)
                .andExpect(status().isUnauthorized());
        assertEquals(0, used());
        commandWith(authorization, signed).andExpect(status().isOk());
        assertEquals(1, used());
    }

    @Test
    void theReadOnlyListDoesNotUseUpItsCredential() throws Exception {
        String authorization = TestKitchenCredentials.authorization(KITCHEN, KID, Spec.closed(ALPHA, null, ""));
        closedProductsWith(authorization, "").andExpect(status().isOk());
        closedProductsWith(authorization, "").andExpect(status().isOk());
        assertEquals(0, used());
    }

    @Test
    void theUsedCredentialIsKeptLongerThanItCouldBeAccepted() throws Exception {
        byte[] body = commandBody(UUID.randomUUID(), product, "OUT_OF_STOCK", "SOLD_OUT", null);
        java.time.Instant now = java.time.Instant.now();
        command(body, Spec.command(ALPHA, STAFF, body), c -> { }).andExpect(status().isOk());
        java.sql.Timestamp expires = jdbc.queryForObject("SELECT expires_at FROM kitchen_used_credentials", java.sql.Timestamp.class);
        // exp (iat + 30 s) + 5 s skew + 5 min margin: well after the last moment the credential could be accepted.
        assertTrue(expires.toInstant().isAfter(now.plusSeconds(30 + 5 + 4 * 60)), "kept for the whole acceptance window and a margin");
    }
}
