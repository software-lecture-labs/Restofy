package com.restofy.menu.infrastructure.security;

import com.restofy.menu.application.security.GuestSessionVerification;
import com.restofy.menu.application.security.GuestSessionVerifier;
import com.restofy.menu.application.security.GuestToken;
import org.springframework.stereotype.Component;

/**
 * Fail-closed default, used while Menu's QR signing key ({@code MENU_QR_CALLER_PRIVATE_KEY}) is not configured: no
 * credential is ever vouched for and every public menu request is a 404. It is a refusal, not an outage: Menu has
 * nothing to retry. With a valid key and configuration the real {@code QrGuestSessionVerifier} is the primary verifier
 * instead (ADR-MENU-008). Do not make this one accept anything: there is no honest way to learn a restaurant from a
 * cookie alone.
 */
@Component
class NotConnectedGuestSessionVerifier implements GuestSessionVerifier {

    @Override
    public GuestSessionVerification verify(GuestToken token) {
        return new GuestSessionVerification.Rejected();
    }
}
