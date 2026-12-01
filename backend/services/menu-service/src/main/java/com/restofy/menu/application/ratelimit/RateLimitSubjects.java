package com.restofy.menu.application.ratelimit;

import java.util.UUID;
import java.util.regex.Pattern;

/**
 * The only places a counter subject is made. Each is built from a verified id or from the TCP peer address of the
 * connection; none is built from a header, a parameter or a body, and every subject is short and of a fixed shape, so
 * the counter table cannot be filled with client-chosen text.
 */
public final class RateLimitSubjects {

    private static final Pattern PEER = Pattern.compile("[0-9A-Fa-f:.%]{1,64}");
    private static final String UNKNOWN_PEER = "unknown";
    private static final Pattern GUEST = Pattern.compile("[0-9a-f]{64}");

    private RateLimitSubjects() { }

    public static String restaurant(UUID restaurantId) {
        return "restaurant:" + restaurantId;
    }

    public static String actor(UUID restaurantId, UUID userId) {
        return "actor:" + restaurantId + ":" + userId;
    }

    /** A verified guest: the one-way fingerprint of its credential (64 hex characters); anything else is refused. */
    public static String guest(String fingerprint) {
        if (fingerprint == null || !GUEST.matcher(fingerprint).matches()) {
            throw new IllegalArgumentException("A guest subject needs a 64 character hex fingerprint.");
        }
        return "guest:" + fingerprint;
    }

    /**
     * The client address as {@code ClientAddressResolver} established it: the socket peer, or, only when that peer is a
     * configured trusted proxy (the API Gateway, {@code MENU_TRUSTED_PROXY_CIDRS}), the first untrusted address from the
     * right of {@code X-Forwarded-For}. Without a trusted proxy behind the Gateway every client resolves to the Gateway, so
     * this key is then coarse; it is only ever used for requests nobody could verify (and as a guest's fallback).
     */
    public static String peer(String remoteAddress) {
        return remoteAddress != null && PEER.matcher(remoteAddress).matches() ? "peer:" + remoteAddress : "peer:" + UNKNOWN_PEER;
    }
}
