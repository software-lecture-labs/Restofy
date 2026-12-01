package com.restofy.menu.infrastructure.security;

import jakarta.servlet.http.HttpServletRequest;

import java.util.Optional;

/**
 * Read-only access, for other infrastructure (the rate limits), to the client identity of a public request whose guest session
 * QR verified: a one-way fingerprint of the verified guest credential. Empty when nothing was verified. Only
 * {@link PublicGuestScopeInterceptor} can bind it; a header, cookie or parameter never can.
 */
public final class VerifiedGuestClient {

    private VerifiedGuestClient() { }

    public static Optional<String> fingerprint(HttpServletRequest request) {
        return VerifiedGuestScope.verifiedClient(request);
    }
}
