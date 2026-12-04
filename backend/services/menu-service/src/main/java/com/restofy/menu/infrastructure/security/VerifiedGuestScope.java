package com.restofy.menu.infrastructure.security;

import com.restofy.menu.application.security.GuestToken;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Optional;
import java.util.UUID;

/**
 * The restaurant QR verified for the current public request, carried as a server-side request attribute. Only
 * {@link PublicGuestScopeInterceptor} can set it (this class is package-private) and a client cannot: request
 * attributes are not headers, cookies or parameters. Reading it is memory access only, so the menu read, which runs in a
 * database transaction, never waits for QR.
 */
final class VerifiedGuestScope {

    private static final String ATTRIBUTE = VerifiedGuestScope.class.getName() + ".restaurant";
    private static final String CLIENT_ATTRIBUTE = VerifiedGuestScope.class.getName() + ".client";
    private static final String FINGERPRINT_DOMAIN = "restofy-menu:rate-limit:guest:";

    private VerifiedGuestScope() { }

    static void bind(HttpServletRequest request, UUID restaurantId, GuestToken token) {
        request.setAttribute(ATTRIBUTE, restaurantId);
        request.setAttribute(CLIENT_ATTRIBUTE, fingerprint(token));
    }

    /**
     * A fixed-shape, one-way identifier of the verified guest credential (SHA-256, 64 hex characters), for per-client rate
     * limits. The credential itself is a 256-bit random secret that is never stored or logged; its hash cannot be turned back
     * into it and only exists for a session QR has just verified, so a client cannot choose or forge it.
     */
    static Optional<String> verifiedClient(HttpServletRequest request) {
        return request.getAttribute(CLIENT_ATTRIBUTE) instanceof String fingerprint ? Optional.of(fingerprint) : Optional.empty();
    }

    private static String fingerprint(GuestToken token) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest((FINGERPRINT_DOMAIN + token.value()).getBytes(StandardCharsets.US_ASCII));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is unavailable", e);
        }
    }

    /** The verified restaurant of the current request, empty when none was verified or there is no request. */
    static Optional<UUID> current() {
        if (RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attributes
                && attributes.getAttribute(ATTRIBUTE, RequestAttributes.SCOPE_REQUEST) instanceof UUID restaurantId) {
            return Optional.of(restaurantId);
        }
        return Optional.empty();
    }
}
