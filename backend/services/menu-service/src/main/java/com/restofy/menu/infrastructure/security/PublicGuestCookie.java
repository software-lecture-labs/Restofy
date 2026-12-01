package com.restofy.menu.infrastructure.security;

import com.restofy.menu.application.security.GuestToken;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;

import java.util.Optional;

/**
 * Reads the guest credential QR issues to the browser ({@code restofy_guest}, ADR-QR-002 K3). Exactly one well-formed
 * cookie of that name counts; none, a malformed value or two cookies of the same name (which one the browser meant is
 * unknowable) mean "no credential". Nothing else is read: not a header, not a query or body field, not the staff
 * cookie. QR decided that Menu may read it only to ask QR's Menu-only internal endpoint (ADR-QR-002 §3, 26 November
 * 2026): the value is passed to the verifier and is never logged, stored or cached, and it grants nothing by itself.
 */
final class PublicGuestCookie {

    static final String NAME = "restofy_guest";

    private PublicGuestCookie() { }

    static Optional<GuestToken> single(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return Optional.empty();
        }
        String value = null;
        int found = 0;
        for (Cookie cookie : cookies) {
            if (NAME.equals(cookie.getName())) {
                found++;
                value = cookie.getValue();
            }
        }
        return found == 1 ? GuestToken.parse(value) : Optional.empty();
    }
}
