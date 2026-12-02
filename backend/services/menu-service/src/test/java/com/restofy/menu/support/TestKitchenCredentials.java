package com.restofy.menu.support;

import io.jsonwebtoken.Jwts;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;

/**
 * Builds the credential the Kitchen service signs its requests with, from the contract of MENU-INT-03: RS256 with a
 * {@code kid}, {@code iss=restofy-kitchen}, {@code sub=kitchen-service}, {@code aud=["restofy-menu"]},
 * {@code token_type=service}, a scope per route, a UUID {@code jti}, {@code iat==nbf}, {@code exp=iat+30}, and
 * {@code restaurant_id}, {@code method}, {@code target}, {@code body_sha256} plus {@code on_behalf_of}. It is written
 * independently of the production filter, so a test changes one claim through {@code tweak} to build exactly one flaw.
 * Keys are generated in the JVM for the test and never written anywhere.
 */
public final class TestKitchenCredentials {

    public static final String COMMAND = "/api/v1/internal/menu/kitchen/availability-commands";
    public static final String CLOSED = "/api/v1/internal/menu/kitchen/closed-products";
    public static final String COMMAND_SCOPE = "menu:availability-command";
    public static final String CLOSED_SCOPE = "menu:closed-products-read";
    public static final String AVAILABILITY = "/api/v1/internal/menu/kitchen/product-availability";
    public static final String AVAILABILITY_SCOPE = "menu:product-availability-read";
    public static final String CATALOG = "/api/v1/internal/menu/kitchen/catalog";
    public static final String CATALOG_SCOPE = "menu:catalog-read";

    private TestKitchenCredentials() {
    }

    public static KeyPair newKey() {
        try {
            KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
            generator.initialize(2048);
            return generator.generateKeyPair();
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    public static String publicKey(KeyPair key) {
        return Base64.getEncoder().encodeToString(key.getPublic().getEncoded());
    }

    /** One request to sign: everything the credential binds. */
    public record Spec(String scope, String method, String target, byte[] body, UUID restaurant, UUID onBehalfOf) {

        public static Spec command(UUID restaurant, UUID user, byte[] body) {
            return new Spec(COMMAND_SCOPE, "POST", COMMAND, body, restaurant, user);
        }

        /** A list request; {@code query} is the exact query string as it will be sent, without the {@code ?}. */
        public static Spec closed(UUID restaurant, UUID userOrNull, String query) {
            return new Spec(CLOSED_SCOPE, "GET", query == null || query.isEmpty() ? CLOSED : CLOSED + "?" + query,
                    new byte[0], restaurant, userOrNull);
        }

        /** A one-product availability read; {@code query} is the exact query string as it will be sent, without the {@code ?}. */
        public static Spec availability(UUID restaurant, String query) {
            return new Spec(AVAILABILITY_SCOPE, "GET", query == null || query.isEmpty() ? AVAILABILITY : AVAILABILITY + "?" + query,
                    new byte[0], restaurant, null);
        }

        public static Spec catalog(UUID restaurant, String query) {
            return new Spec(CATALOG_SCOPE, "GET", query == null || query.isEmpty() ? CATALOG : CATALOG + "?" + query,
                    new byte[0], restaurant, null);
        }
    }

    public static Map<String, Object> claims(Spec spec, Instant now) {
        Map<String, Object> claims = new LinkedHashMap<>();
        long issuedAt = now.getEpochSecond();
        claims.put("iss", "restofy-kitchen");
        claims.put("sub", "kitchen-service");
        claims.put("aud", List.of("restofy-menu"));
        claims.put("jti", UUID.randomUUID().toString());
        claims.put("iat", issuedAt);
        claims.put("nbf", issuedAt);
        claims.put("exp", issuedAt + 30);
        claims.put("token_type", "service");
        claims.put("scope", spec.scope());
        claims.put("restaurant_id", spec.restaurant().toString());
        if (spec.onBehalfOf() != null) {
            claims.put("on_behalf_of", spec.onBehalfOf().toString());
        }
        claims.put("method", spec.method());
        claims.put("target", spec.target());
        claims.put("body_sha256", digest(spec.body()));
        return claims;
    }

    /** The complete header value ({@code Service <jwt>}) signed with {@code key} under {@code kid}. */
    public static String authorization(KeyPair key, String kid, Spec spec, Instant now, Consumer<Map<String, Object>> tweak) {
        Map<String, Object> claims = claims(spec, now);
        tweak.accept(claims);
        return "Service " + Jwts.builder().header().keyId(kid).and().claims(claims).signWith(key.getPrivate(), Jwts.SIG.RS256).compact();
    }

    public static String authorization(KeyPair key, String kid, Spec spec) {
        return authorization(key, kid, spec, Instant.now(), c -> { });
    }

    /** A well-formed credential with no signature at all ({@code alg=none}). */
    public static String unsecured(Spec spec, String kid) {
        return "Service " + Jwts.builder().header().keyId(kid).and().claims(claims(spec, Instant.now())).compact();
    }

    /** A credential signed with a shared secret (HS256), the classic algorithm-confusion attempt. */
    public static String hmac(SecretKey secret, Spec spec, String kid) {
        return "Service " + Jwts.builder().header().keyId(kid).and().claims(claims(spec, Instant.now()))
                .signWith(secret, Jwts.SIG.HS256).compact();
    }

    public static String digest(byte[] body) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(body));
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    public static byte[] commandBody(UUID commandId, UUID product, String status, String reasonCode, Long expectedVersion) {
        String json = "{\"commandId\":\"" + commandId + "\",\"productId\":\"" + product + "\",\"targetStatus\":\"" + status
                + "\",\"reasonCode\":" + (reasonCode == null ? "null" : "\"" + reasonCode + "\"")
                + ",\"reasonText\":null" + (expectedVersion == null ? "" : ",\"expectedVersion\":" + expectedVersion) + "}";
        return json.getBytes(StandardCharsets.UTF_8);
    }
}
