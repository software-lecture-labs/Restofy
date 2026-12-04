package com.restofy.menu.application.security;

import java.util.Optional;
import java.util.UUID;

/**
 * Turns the restaurant reference of a public menu request into a restaurant id <b>that was verified by a
 * trusted source</b> (QR's guest-session verification; an Admin restaurant registry does not exist). The reference is client input and proves nothing by itself, so an implementation must verify it
 * and answer empty for anything it cannot vouch for, never guess.
 *
 * <p>The production implementation ({@code GuestSessionRestaurantScopeResolver}) trusts only a restaurant that QR's
 * guest-session verification ({@link GuestSessionVerifier}) vouched for in the web layer of the same request, and only if
 * the URL names that restaurant. The restaurant comes only from a verified QR guest session. Without Menu's QR key the
 * verifier is the fail-closed default, so nothing is verified and every reference is empty; an invalid session, a URL naming
 * another restaurant or QR being unreachable never yields a restaurant either. Resolving a restaurant grants read access to its public menu only: never an order, a
 * table session or any staff authority.
 */
public interface PublicRestaurantScopeResolver {

    Optional<UUID> resolve(String restaurantRef);
}
