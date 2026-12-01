package com.restofy.menu.api;

import com.restofy.menu.support.TestKitchenCredentials;
import com.restofy.menu.support.TestKitchenCredentials.Spec;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;

import static com.restofy.menu.support.TestKitchenCredentials.commandBody;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The Kitchen service identity: every flaw of the credential, of what it is bound to and of the request around it is
 * refused with the right status and the fixed code CALLER_REFUSED, and a refused request reaches no database. Each test
 * builds exactly one flaw with an independent signer.
 */
@ExtendWith(OutputCaptureExtension.class)
class KitchenCallerSecurityApiTests extends AbstractKitchenEndpointTest {

    private byte[] body() {
        return commandBody(UUID.randomUUID(), product, "OUT_OF_STOCK", "SOLD_OUT", null);
    }

    private void refused(ResultActions result, int status) throws Exception {
        result.andExpect(status().is(status)).andExpect(jsonPath("$.code").value("CALLER_REFUSED"));
        assertEquals("AVAILABLE/0", state(product));
        assertEquals(0, count("product_availability_commands"));
        assertEquals(0, count("product_availability_history"));
    }

    private void flaw(Consumer<Map<String, Object>> tweak, int status) throws Exception {
        byte[] body = body();
        refused(command(body, Spec.command(ALPHA, STAFF, body), tweak), status);
    }

    @Test
    void aCorrectCredentialIsAccepted() throws Exception {
        command(body()).andExpect(status().isOk());
    }

    @Test
    void noCredentialOrAWrongSchemeIs401() throws Exception {
        byte[] body = body();
        refused(mvc.perform(post(TestKitchenCredentials.COMMAND).contentType(MediaType.APPLICATION_JSON).content(body)), 401);
        refused(commandWith("Bearer " + TestKitchenCredentials.authorization(KITCHEN, KID, Spec.command(ALPHA, STAFF, body))
                .substring("Service ".length()), body), 401);
        refused(commandWith("Service ", body), 401);
        refused(commandWith("Service not.a.jwt", body), 401);
        refused(commandWith("Basic Zm9vOmJhcg==", body), 401);
        refused(commandWith("service " + "x", body), 401);
    }

    @Test
    void aCredentialFromAnUnknownKeyOrKidIs401() throws Exception {
        byte[] body = body();
        Spec spec = Spec.command(ALPHA, STAFF, body);
        refused(commandWith(TestKitchenCredentials.authorization(STRANGER, KID, spec), body), 401);
        refused(commandWith(TestKitchenCredentials.authorization(KITCHEN, "unknown-kid", spec), body), 401);
        refused(commandWith(TestKitchenCredentials.authorization(KITCHEN, UNLISTED_KID, spec), body), 401);
        refused(commandWith(TestKitchenCredentials.authorization(KITCHEN, "", spec), body), 401);
    }

    @Test
    void aCredentialWithoutKidIs401() throws Exception {
        byte[] body = body();
        Spec spec = Spec.command(ALPHA, STAFF, body);
        String noKid = "Service " + io.jsonwebtoken.Jwts.builder().claims(TestKitchenCredentials.claims(spec, Instant.now()))
                .signWith(KITCHEN.getPrivate(), io.jsonwebtoken.Jwts.SIG.RS256).compact();
        refused(commandWith(noKid, body), 401);
    }

    @Test
    void unsignedAndSharedSecretCredentialsAreRefused() throws Exception {
        byte[] body = body();
        Spec spec = Spec.command(ALPHA, STAFF, body);
        refused(commandWith(TestKitchenCredentials.unsecured(spec, KID), body), 401);
        SecretKey secret = new SecretKeySpec("0123456789abcdef0123456789abcdef".getBytes(StandardCharsets.UTF_8), "HmacSHA256");
        refused(commandWith(TestKitchenCredentials.hmac(secret, spec, KID), body), 401);
        // HS256 keyed with the PUBLIC key bytes (algorithm confusion).
        SecretKey publicAsSecret = new SecretKeySpec(KITCHEN.getPublic().getEncoded(), "HmacSHA256");
        refused(commandWith(TestKitchenCredentials.hmac(publicAsSecret, spec, KID), body), 401);
    }

    @Test
    void aTamperedPayloadOrSignatureIs401() throws Exception {
        byte[] body = body();
        String good = TestKitchenCredentials.authorization(KITCHEN, KID, Spec.command(ALPHA, STAFF, body));
        String[] parts = good.substring("Service ".length()).split("\\.");
        String forgedPayload = java.util.Base64.getUrlEncoder().withoutPadding().encodeToString(
                new String(java.util.Base64.getUrlDecoder().decode(parts[1]), StandardCharsets.UTF_8)
                        .replace(ALPHA.toString(), BETA.toString()).getBytes(StandardCharsets.UTF_8));
        refused(commandWith("Service " + parts[0] + "." + forgedPayload + "." + parts[2], body), 401);
        refused(commandWith("Service " + parts[0] + "." + parts[1] + ".AAAA", body), 401);
    }

    @Test
    void wrongIssuerSubjectAudienceOrTokenTypeIs401() throws Exception {
        flaw(c -> c.put("iss", "restofy-order"), 401);
        flaw(c -> c.put("sub", "order-service"), 401);
        flaw(c -> c.put("aud", List.of("restofy-order")), 401);
        flaw(c -> c.put("aud", "restofy-order"), 401);
        flaw(c -> c.remove("aud"), 401);
        flaw(c -> c.put("token_type", "access"), 401);
        flaw(c -> c.remove("token_type"), 401);
    }

    @Test
    void aCredentialAlsoMeantForAnotherServiceIs401() throws Exception {
        flaw(c -> c.put("aud", List.of("restofy-menu", "restofy-order")), 401);
    }

    @Test
    void lifetimeRulesAreEnforced() throws Exception {
        byte[] body = body();
        Spec spec = Spec.command(ALPHA, STAFF, body);
        Instant now = Instant.now();
        // expired well beyond the skew
        refused(commandWith(TestKitchenCredentials.authorization(KITCHEN, KID, spec, now.minusSeconds(120), c -> { }), body), 401);
        // issued in the future beyond the skew
        refused(commandWith(TestKitchenCredentials.authorization(KITCHEN, KID, spec, now.plusSeconds(120), c -> { }), body), 401);
        // longer than 30 seconds
        flaw(c -> c.put("exp", ((Number) c.get("iat")).longValue() + 31), 401);
        flaw(c -> c.put("exp", ((Number) c.get("iat")).longValue() + 3600), 401);
        // nbf differs from iat, a missing exp, an exp before iat
        flaw(c -> c.put("nbf", ((Number) c.get("iat")).longValue() + 1), 401);
        flaw(c -> c.remove("exp"), 401);
        flaw(c -> c.remove("iat"), 401);
        flaw(c -> c.put("exp", ((Number) c.get("iat")).longValue() - 1), 401);
        // a small clock difference (within the 5 second skew) is accepted
        command(body, spec, c -> { }).andExpect(status().isOk());
    }

    @Test
    void aSmallClockSkewIsTolerated() throws Exception {
        byte[] body = body();
        Spec spec = Spec.command(ALPHA, STAFF, body);
        commandWith(TestKitchenCredentials.authorization(KITCHEN, KID, spec, Instant.now().plusSeconds(3), c -> { }), body)
                .andExpect(status().isOk());
    }

    @Test
    void theJtiMustBeACanonicalUuid() throws Exception {
        flaw(c -> c.put("jti", "not-a-uuid"), 401);
        flaw(c -> c.put("jti", UUID.randomUUID().toString().toUpperCase()), 401);
        flaw(c -> c.remove("jti"), 401);
    }

    @Test
    void theScopeMustBeTheOneOfTheRoute() throws Exception {
        flaw(c -> c.put("scope", TestKitchenCredentials.CLOSED_SCOPE), 403);
        flaw(c -> c.put("scope", "menu:catalog-read"), 403);
        flaw(c -> c.put("scope", "menu:availability-command menu:closed-products-read"), 403);
        flaw(c -> c.remove("scope"), 403);
    }

    @Test
    void theMethodTargetAndBodyMustBeBoundToThisRequest() throws Exception {
        flaw(c -> c.put("method", "GET"), 403);
        flaw(c -> c.remove("method"), 403);
        flaw(c -> c.put("target", TestKitchenCredentials.CLOSED), 403);
        flaw(c -> c.put("target", TestKitchenCredentials.COMMAND + "?x=1"), 403);
        flaw(c -> c.remove("target"), 403);
        flaw(c -> c.put("body_sha256", TestKitchenCredentials.digest("{}".getBytes(StandardCharsets.UTF_8))), 403);
        flaw(c -> c.remove("body_sha256"), 403);
        flaw(c -> c.put("body_sha256", TestKitchenCredentials.digest(new byte[0]).toUpperCase()), 403);
    }

    @Test
    void aBodyDifferentFromTheSignedOneIs403() throws Exception {
        byte[] signed = body();
        byte[] sent = commandBody(UUID.randomUUID(), product, "TEMPORARILY_CLOSED", "SOLD_OUT", null);
        refused(commandWith(TestKitchenCredentials.authorization(KITCHEN, KID, Spec.command(ALPHA, STAFF, signed)), sent), 403);
    }

    @Test
    void aQueryStringOnTheCommandRouteIs403EvenWhenSigned() throws Exception {
        byte[] body = body();
        String target = TestKitchenCredentials.COMMAND + "?restaurantId=" + BETA;
        Spec spec = new Spec(TestKitchenCredentials.COMMAND_SCOPE, "POST", target, body, ALPHA, STAFF);
        refused(mvc.perform(post(target).header(HttpHeaders.AUTHORIZATION, TestKitchenCredentials.authorization(KITCHEN, KID, spec))
                .contentType(MediaType.APPLICATION_JSON).content(body)), 403);
    }

    @Test
    void theRestaurantMustBeAnAuthorizedCanonicalUuid() throws Exception {
        flaw(c -> c.put("restaurant_id", BETA.toString()), 403);
        flaw(c -> c.put("restaurant_id", UUID.randomUUID().toString()), 403);
        flaw(c -> c.put("restaurant_id", ALPHA.toString().toUpperCase()), 403);
        flaw(c -> c.put("restaurant_id", "*"), 403);
        flaw(c -> c.put("restaurant_id", ""), 403);
        flaw(c -> c.put("restaurant_id", List.of(ALPHA.toString())), 403);
        flaw(c -> c.remove("restaurant_id"), 403);
    }

    @Test
    void aTrustedKeyWithoutARestaurantEntryActsForNoRestaurant() throws Exception {
        byte[] body = body();
        for (UUID restaurant : new UUID[] {ALPHA, BETA}) {
            refused(commandWith(TestKitchenCredentials.authorization(UNLISTED, UNLISTED_KID, Spec.command(restaurant, STAFF, body)), body), 403);
        }
        refused(closedProductsWith(TestKitchenCredentials.authorization(UNLISTED, UNLISTED_KID,
                Spec.closed(ALPHA, null, "")), ""), 403);
    }

    @Test
    void onBehalfOfIsRequiredForACommandAndMustBeACanonicalUuid() throws Exception {
        flaw(c -> c.remove("on_behalf_of"), 403);
        flaw(c -> c.put("on_behalf_of", "not-a-uuid"), 403);
        flaw(c -> c.put("on_behalf_of", STAFF.toString().toUpperCase()), 403);
        flaw(c -> c.put("on_behalf_of", ""), 403);
        flaw(c -> c.put("on_behalf_of", 42), 403);
    }

    @Test
    void onBehalfOfGrantsNothing() throws Exception {
        // Naming any user, even one that is nobody Menu knows, never lets a request into another restaurant.
        UUID foreign = fixture.visible(BETA, fixture.root(BETA, "Main"), "Foreign");
        byte[] body = commandBody(UUID.randomUUID(), foreign, "OUT_OF_STOCK", "SOLD_OUT", null);
        command(body, Spec.command(ALPHA, UUID.randomUUID(), body), c -> { }).andExpect(status().isNotFound());
        assertEquals("AVAILABLE/0", state(foreign));
    }

    @Test
    void browserHeadersAndDuplicateAuthorizationAreRefused() throws Exception {
        byte[] body = body();
        String authorization = TestKitchenCredentials.authorization(KITCHEN, KID, Spec.command(ALPHA, STAFF, body));
        for (var extra : List.of(Map.entry(HttpHeaders.COOKIE, "restofy_access=abc"), Map.entry(HttpHeaders.ORIGIN, "http://localhost:5000"),
                Map.entry(HttpHeaders.CONTENT_ENCODING, "gzip"))) {
            refused(mvc.perform(post(TestKitchenCredentials.COMMAND).header(HttpHeaders.AUTHORIZATION, authorization)
                    .header(extra.getKey(), extra.getValue()).contentType(MediaType.APPLICATION_JSON).content(body)), 401);
        }
        refused(mvc.perform(post(TestKitchenCredentials.COMMAND).header(HttpHeaders.AUTHORIZATION, authorization, authorization)
                .contentType(MediaType.APPLICATION_JSON).content(body)), 401);
    }

    @Test
    void anotherMethodOrPathUnderTheKitchenPrefixIs403EvenWithAValidCredential() throws Exception {
        byte[] body = body();
        String command = TestKitchenCredentials.authorization(KITCHEN, KID, Spec.command(ALPHA, STAFF, body));
        refused(mvc.perform(put(TestKitchenCredentials.COMMAND).header(HttpHeaders.AUTHORIZATION, command)
                .contentType(MediaType.APPLICATION_JSON).content(body)), 403);
        refused(mvc.perform(delete(TestKitchenCredentials.COMMAND).header(HttpHeaders.AUTHORIZATION, command)), 403);
        refused(mvc.perform(get(TestKitchenCredentials.COMMAND).header(HttpHeaders.AUTHORIZATION, command)), 403);
        refused(mvc.perform(post(TestKitchenCredentials.COMMAND + "/").header(HttpHeaders.AUTHORIZATION, command)
                .contentType(MediaType.APPLICATION_JSON).content(body)), 403);
        refused(mvc.perform(post("/api/v1/internal/menu/kitchen/other").header(HttpHeaders.AUTHORIZATION, command)
                .contentType(MediaType.APPLICATION_JSON).content(body)), 403);
        refused(mvc.perform(post("/api/v1/internal/menu/kitchen/closed-products").header(HttpHeaders.AUTHORIZATION, command)
                .contentType(MediaType.APPLICATION_JSON).content(body)), 403);
    }

    @Test
    void aStaffStyleRequestOrForgedIdentityHeadersOpenNothing() throws Exception {
        byte[] body = body();
        mvc.perform(post(TestKitchenCredentials.COMMAND).header("X-Role", "KITCHEN").header("X-Service-Name", "kitchen-service")
                .header("X-Restaurant-Id", ALPHA).header("X-User-Id", STAFF).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("CALLER_REFUSED"));
        assertEquals("AVAILABLE/0", state(product));
    }

    @Test
    void theKitchenPrefixIsNotReachableThroughTheStaffApi() throws Exception {
        // A staff-style Origin + Cookie request never gets in; neither does a credential on a staff path.
        byte[] body = body();
        String authorization = TestKitchenCredentials.authorization(KITCHEN, KID, Spec.command(ALPHA, STAFF, body));
        int status = mvc.perform(post("/api/v1/menu/products/" + product + "/availability").header(HttpHeaders.AUTHORIZATION, authorization)
                .contentType(MediaType.APPLICATION_JSON).content(body)).andReturn().getResponse().getStatus();
        assertTrue(status == 401 || status == 403, "status " + status);
        assertEquals("AVAILABLE/0", state(product));
    }

    @Test
    void refusedRequestsLeaveNoSecretInTheLogs(CapturedOutput output) throws Exception {
        byte[] body = body();
        String good = TestKitchenCredentials.authorization(KITCHEN, KID, Spec.command(ALPHA, STAFF, body));
        String forged = TestKitchenCredentials.authorization(STRANGER, KID, Spec.command(ALPHA, STAFF, body));
        String token = good.substring("Service ".length());
        String forgedToken = forged.substring("Service ".length());
        commandWith(forged, body).andExpect(status().isUnauthorized());
        commandWith("Service " + token.substring(0, token.length() - 4) + "AAAA", body).andExpect(status().isUnauthorized());
        command(body).andExpect(status().isOk());
        command(commandBody(UUID.randomUUID(), UUID.randomUUID(), "OUT_OF_STOCK", "SOLD_OUT", null)).andExpect(status().isNotFound());
        commandWith(good, "{broken".getBytes(StandardCharsets.UTF_8)).andExpect(status().isForbidden());

        String logs = output.getAll();
        assertFalse(logs.contains(token), "a credential reached the logs");
        assertFalse(logs.contains(forgedToken), "a forged credential reached the logs");
        assertFalse(logs.contains(token.split("\\.")[1]), "a credential payload reached the logs");
        assertFalse(logs.contains(TestKitchenCredentials.publicKey(KITCHEN)), "a public key reached the logs");
        assertFalse(logs.contains("PRIVATE KEY"), "key material reached the logs");
        assertFalse(logs.contains(java.util.Base64.getEncoder().encodeToString(KITCHEN.getPrivate().getEncoded())));
    }

    @Test
    void successfulAndFailedCommandsAreNotLoggedWithTheirContent(CapturedOutput output) throws Exception {
        String secretText = "MARKER-TEXT-" + UUID.randomUUID();
        byte[] body = ("{\"commandId\":\"" + UUID.randomUUID() + "\",\"productId\":\"" + product
                + "\",\"targetStatus\":\"OUT_OF_STOCK\",\"reasonCode\":\"SOLD_OUT\",\"reasonText\":\"" + secretText + "\"}")
                .getBytes(StandardCharsets.UTF_8);
        command(body).andExpect(status().isOk());
        command(("{\"reasonText\":\"" + secretText + "\",").getBytes(StandardCharsets.UTF_8)).andExpect(status().isBadRequest());
        assertFalse(output.getAll().contains(secretText));
    }
}
