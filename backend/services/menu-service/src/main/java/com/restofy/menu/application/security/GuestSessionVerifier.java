package com.restofy.menu.application.security;

/**
 * The port to the guest-session verification that QR owns. Menu hands it the guest credential of a public menu request
 * and gets back the restaurant QR vouches for: that is the only source of the restaurant of a customer read (see
 * ADR-MENU-008 and {@code docs/menu-service/requests/qr-request-01.md}).
 *
 * <p>Contract for every implementation, because Menu turns the answer into HTTP:
 * <ul>
 *   <li>{@link GuestSessionVerification.Verified} only when the trusted source accepted this credential. The restaurant
 *       comes from that answer, never from the request.</li>
 *   <li>{@link GuestSessionVerification.Rejected} only when the source positively refused the credential (Menu answers
 *       the same 404 as for any unverified restaurant).</li>
 *   <li>{@link GuestSessionVerification.Unavailable} for everything else: unreachable, timeout, the source refusing
 *       Menu's service identity, a rate limit, a malformed or contradictory answer (Menu answers 503 and serves nothing).
 *       A failure is never reported as a refusal and never as a success.</li>
 * </ul>
 * An implementation must not log, store or echo the credential, and must not call anything while a Menu database
 * transaction is open: it is called from the web layer before the menu is read.
 *
 * <p>Production: when Menu's own signing key ({@code MENU_QR_CALLER_PRIVATE_KEY}) and the QR settings are configured and valid,
 * the implementation is {@code QrGuestSessionVerifier}, which asks QR's Menu-only internal endpoint with a signed service
 * credential (ADR-MENU-008). Without a key the connection is off: {@code NotConnectedGuestSessionVerifier} verifies nothing
 * and every public menu request is a 404 (fail-closed). An invalid key or setting stops the application at startup.
 */
public interface GuestSessionVerifier {

    GuestSessionVerification verify(GuestToken token);
}
