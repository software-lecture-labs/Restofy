package com.restofy.menu.infrastructure.security;

import com.restofy.menu.application.security.TrustedKitchenCaller;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Instant;
import java.util.Collections;
import java.util.HexFormat;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Verifies the request-bound service credential of the Kitchen service on its four internal routes (KITCHEN-REQUEST-01):
 * the availability command ({@code POST}), the closed-products list ({@code GET}), the catalogue and the one-product availability read
 * ({@code GET}, MENU-06). It knows no other caller and nothing a
 * browser sends: a request with a {@code Cookie}, {@code Origin} or {@code Content-Encoding} header is refused, and the staff
 * and guest identities of Menu never reach this chain.
 *
 * <p>Checks, in this order (401 for the credential, 403 for what it is bound to):
 * <ol>
 *   <li>Exactly one {@code Authorization: Service <jwt>}; RS256 only; the key is chosen by {@code kid} from the configured
 *       Kitchen keys (none configured: everything is 401).</li>
 *   <li>{@code iss=restofy-kitchen}, {@code sub=kitchen-service}, {@code aud=restofy-menu} (the ONLY audience),
 *       {@code token_type=service}; {@code iat==nbf}, a lifetime of at most 30 seconds from {@code iat}, not valid in the
 *       future and not expired (a 5 second clock skew is allowed either way); a canonical UUID {@code jti}.</li>
 *   <li>A known route (method and exact path), its own {@code scope} ({@code menu:availability-command} for the command,
 *       {@code menu:closed-products-read} for the closed list, {@code menu:catalog-read} for the catalogue,
 *       {@code menu:product-availability-read} for the one-product read), a
 *       canonical {@code restaurant_id}, {@code method} and {@code target}
 *       (path plus the exact query string) bound to this request, and the SHA-256 of the exact body. For a command a
 *       canonical {@code on_behalf_of} user id is required too; for a read it is optional. It is audit information and
 *       grants nothing; a malformed one is refused.</li>
 *   <li><b>The key must be authorized for that restaurant</b> ({@link KitchenCallerSettings}): a key with no restaurant entry
 *       may act for no restaurant at all, so it is 403 for every request.</li>
 * </ol>
 * The restaurant of the request is the one in the verified credential and nowhere else: the body and every header are
 * ignored for it.
 *
 * <p><b>One-time use on the command route.</b> After every other check, the credential's {@code jti} is recorded durably
 * ({@link KitchenCredentialReplayGuard}) before the command runs; a second use of the same credential is 401
 * {@code CALLER_REFUSED} ("this attempt did nothing"). Without this, a command refused the first time (for example
 * {@code VERSION_CONFLICT}, which leaves no record) could be applied by re-sending the same signed request once the state had
 * changed, although Kitchen treats every refusal as final. If the record cannot be written the request is refused with 503
 * (an unknown outcome for Kitchen), never let through. The reads do not consume their credential.
 */
final class KitchenCallerFilter extends OncePerRequestFilter {

    @SuppressWarnings("java:S1075") // a fixed route of the signed contract (ADR-MENU-010), never configurable: the security matchers and the signature bind it
    static final String COMMAND_PATH = "/api/v1/internal/menu/kitchen/availability-commands";
    @SuppressWarnings("java:S1075") // a fixed route of the signed contract (ADR-MENU-010), never configurable: the security matchers and the signature bind it
    static final String CLOSED_PRODUCTS_PATH = "/api/v1/internal/menu/kitchen/closed-products";
    @SuppressWarnings("java:S1075") // a fixed route of the signed contract (MENU-06), never configurable: the security matchers and the signature bind it
    static final String PRODUCT_AVAILABILITY_PATH = "/api/v1/internal/menu/kitchen/product-availability";
    @SuppressWarnings("java:S1075") // fixed signed route, like the three existing Kitchen routes above
    static final String CATALOG_PATH = "/api/v1/internal/menu/kitchen/catalog";
    static final String COMMAND_SCOPE = "menu:availability-command";
    static final String CLOSED_PRODUCTS_SCOPE = "menu:closed-products-read";
    static final String PRODUCT_AVAILABILITY_SCOPE = "menu:product-availability-read";
    static final String CATALOG_SCOPE = "menu:catalog-read";
    static final String COMMAND_AUTHORITY = "KITCHEN_AVAILABILITY_COMMAND";
    static final String CLOSED_PRODUCTS_AUTHORITY = "KITCHEN_CLOSED_PRODUCTS_READ";
    static final String PRODUCT_AVAILABILITY_AUTHORITY = "KITCHEN_PRODUCT_AVAILABILITY_READ";
    static final String CATALOG_AUTHORITY = "KITCHEN_CATALOG_READ";
    static final String ISSUER = "restofy-kitchen";
    static final String SUBJECT = "kitchen-service";
    static final String AUDIENCE = "restofy-menu";
    static final long MAX_LIFETIME_SECONDS = 30;
    static final long SKEW_SECONDS = 5;
    static final String REFUSED = "CALLER_REFUSED";
    static final String TOO_LARGE = "REQUEST_TOO_LARGE";
    static final String CHECK_UNAVAILABLE = "CALLER_CHECK_UNAVAILABLE";
    private static final Logger LOG = LoggerFactory.getLogger(KitchenCallerFilter.class);
    private static final String SCHEME = "Service ";
    private static final int MAX_CREDENTIAL_LENGTH = 4096;

    private final KitchenCallerSettings settings;
    private final KitchenCredentialReplayGuard replayGuard;
    private final Clock clock;

    KitchenCallerFilter(KitchenCallerSettings settings, KitchenCredentialReplayGuard replayGuard, Clock clock) {
        this.settings = settings;
        this.replayGuard = replayGuard;
        this.clock = clock;
    }

    /** The key id and claims of a credential that passed every cryptographic and lifetime check. */
    private record Verified(String keyId, Claims claims) { }

    /** A route of the Kitchen contract: the one scope, authority and method that may reach it. */
    private record Route(String method, String path, String scope, String authority, boolean needsOnBehalfOf) {

        boolean is(HttpServletRequest request) {
            return method.equals(request.getMethod()) && path.equals(request.getRequestURI());
        }
    }

    private static final Route COMMAND = new Route("POST", COMMAND_PATH, COMMAND_SCOPE, COMMAND_AUTHORITY, true);
    private static final Route CLOSED_PRODUCTS = new Route("GET", CLOSED_PRODUCTS_PATH, CLOSED_PRODUCTS_SCOPE,
            CLOSED_PRODUCTS_AUTHORITY, false);
    private static final Route PRODUCT_AVAILABILITY = new Route("GET", PRODUCT_AVAILABILITY_PATH, PRODUCT_AVAILABILITY_SCOPE,
            PRODUCT_AVAILABILITY_AUTHORITY, false);
    private static final Route CATALOG = new Route("GET", CATALOG_PATH, CATALOG_SCOPE, CATALOG_AUTHORITY, false);

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        if (hasUnexpectedHeaders(request)) {
            reject(response, HttpStatus.UNAUTHORIZED, REFUSED);
            return;
        }
        final Verified verified;
        try {
            verified = authenticate(request.getHeader(HttpHeaders.AUTHORIZATION));
        } catch (JwtException | IllegalArgumentException _) {
            reject(response, HttpStatus.UNAUTHORIZED, REFUSED);
            return;
        }
        if (request.getContentLengthLong() > KitchenSignedRequest.MAX_BODY_BYTES) {
            reject(response, HttpStatus.CONTENT_TOO_LARGE, TOO_LARGE);
            return;
        }
        // Chunked bodies have no Content-Length: the read itself is bounded.
        byte[] body = request.getInputStream().readNBytes(KitchenSignedRequest.MAX_BODY_BYTES + 1);
        if (body.length > KitchenSignedRequest.MAX_BODY_BYTES) {
            reject(response, HttpStatus.CONTENT_TOO_LARGE, TOO_LARGE);
            return;
        }
        Route route = route(request);
        Optional<TrustedKitchenCaller> caller = route == null ? Optional.empty()
                : boundCaller(request, route, verified.claims(), body);
        if (caller.isEmpty() || !settings.mayActFor(verified.keyId(), caller.get().restaurantId())) {
            reject(response, HttpStatus.FORBIDDEN, REFUSED);
            return;
        }
        if (route == COMMAND && !firstUse(verified, response)) {
            return;
        }
        serve(request, response, chain, body, caller.get(), verified.keyId(), route.authority());
    }

    /** Records the command credential as used; false (and the response written) for a second use or an unavailable record. */
    private boolean firstUse(Verified verified, HttpServletResponse response) throws IOException {
        Instant acceptableUntil = JwtClock.instant(verified.claims().getExpiration()).plusSeconds(SKEW_SECONDS);
        try {
            if (replayGuard.firstUse(verified.keyId(), UUID.fromString(verified.claims().getId()), acceptableUntil)) {
                return true;
            }
            reject(response, HttpStatus.UNAUTHORIZED, REFUSED);
        } catch (DataAccessException e) {
            // Class name only: no SQL text, no credential.
            LOG.warn("Kitchen credential could not be recorded ({}); request refused", e.getClass().getSimpleName());
            reject(response, HttpStatus.SERVICE_UNAVAILABLE, CHECK_UNAVAILABLE);
        }
        return false;
    }

    private static Route route(HttpServletRequest request) {
        if (COMMAND.is(request)) {
            return COMMAND;
        }
        if (CLOSED_PRODUCTS.is(request)) {
            return CLOSED_PRODUCTS;
        }
        if (PRODUCT_AVAILABILITY.is(request)) {
            return PRODUCT_AVAILABILITY;
        }
        return CATALOG.is(request) ? CATALOG : null;
    }

    private Verified authenticate(String header) {
        if (header == null || !header.startsWith(SCHEME) || header.length() > MAX_CREDENTIAL_LENGTH + SCHEME.length()) {
            throw new IllegalArgumentException("Invalid Kitchen authorization");
        }
        var jws = Jwts.parser().keyLocator(h -> settings.key(h.get("kid") instanceof String id ? id : null))
                .sig().clear().add(Jwts.SIG.RS256).and()
                .clock(JwtClock.of(clock)).clockSkewSeconds(SKEW_SECONDS)
                .requireIssuer(ISSUER).requireSubject(SUBJECT).requireAudience(AUDIENCE).require("token_type", "service")
                .build().parseSignedClaims(header.substring(SCHEME.length()));
        Claims claims = jws.getPayload();
        Instant issued = JwtClock.instant(claims.getIssuedAt());
        Instant notBefore = JwtClock.instant(claims.getNotBefore());
        Instant expiration = JwtClock.instant(claims.getExpiration());
        Instant now = clock.instant();
        if (issued == null || !issued.equals(notBefore) || expiration == null
                || issued.isAfter(now.plusSeconds(SKEW_SECONDS))
                || expiration.isBefore(now.minusSeconds(SKEW_SECONDS)) || !expiration.isAfter(issued)
                || expiration.isAfter(issued.plusSeconds(MAX_LIFETIME_SECONDS))
                || !standardUuid(claims.getId()) || !Set.of(AUDIENCE).equals(claims.getAudience())) {
            throw new IllegalArgumentException("Invalid Kitchen credential lifetime or identifier");
        }
        return new Verified(jws.getHeader().getKeyId(), claims);
    }

    private static boolean standardUuid(String value) {
        if (value == null || value.length() != 36) {
            return false;
        }
        try {
            return UUID.fromString(value).toString().equals(value);
        } catch (IllegalArgumentException _) {
            return false;
        }
    }

    private static boolean hasUnexpectedHeaders(HttpServletRequest request) {
        return request.getHeader(HttpHeaders.COOKIE) != null || request.getHeader(HttpHeaders.ORIGIN) != null
                || request.getHeader(HttpHeaders.CONTENT_ENCODING) != null
                || Collections.list(request.getHeaders(HttpHeaders.AUTHORIZATION)).size() != 1;
    }

    /**
     * The caller of the credential when scope, route, target and body are all bound to THIS request, otherwise empty. The
     * signed {@code target} is the request path plus the exact query string as sent, so a list request cannot be replayed
     * with other filters or another page.
     */
    private static Optional<TrustedKitchenCaller> boundCaller(HttpServletRequest request, Route route, Claims claims,
            byte[] body) {
        String query = request.getQueryString();
        String target = request.getRequestURI() + (query == null ? "" : "?" + query);
        if (!route.scope().equals(claims.get("scope")) || !route.method().equals(claims.get("method"))
                || !target.equals(claims.get("target")) || (route == COMMAND && query != null)
                || !digest(body).equals(claims.get("body_sha256"))) {
            return Optional.empty();
        }
        Optional<UUID> restaurant = canonicalUuid(claims.get("restaurant_id"));
        if (restaurant.isEmpty()) {
            return Optional.empty();
        }
        Object rawUser = claims.get("on_behalf_of");
        Optional<UUID> user = canonicalUuid(rawUser);
        if (rawUser != null && user.isEmpty() || route.needsOnBehalfOf() && user.isEmpty()) {
            return Optional.empty();
        }
        return Optional.of(new TrustedKitchenCaller(restaurant.get(), user.orElse(null)));
    }

    private static Optional<UUID> canonicalUuid(Object raw) {
        if (raw instanceof String text && standardUuid(text)) {
            return Optional.of(UUID.fromString(text));
        }
        return Optional.empty();
    }

    private static String digest(byte[] body) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(body));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is unavailable", e);
        }
    }

    private void serve(HttpServletRequest request, HttpServletResponse response, FilterChain chain, byte[] body,
            TrustedKitchenCaller caller, String keyId, String authority) throws IOException, ServletException {
        var context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(UsernamePasswordAuthenticationToken.authenticated(keyId, null,
                AuthorityUtils.createAuthorityList(authority)));
        SecurityContextHolder.setContext(context);
        RequestKitchenCallerProvider.bind(request, caller);
        try {
            chain.doFilter(new KitchenSignedRequest(request, body), response);
        } finally {
            SecurityContextHolder.clearContext();
        }
    }

    /** A refusal: fixed text, a machine code, never a value from the request. */
    static void reject(HttpServletResponse response, HttpStatus status, String code) throws IOException {
        response.setStatus(status.value());
        response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
        response.getWriter().write("{\"status\":" + status.value() + ",\"title\":\"" + status.getReasonPhrase()
                + "\",\"code\":\"" + code + "\"}");
    }
}
