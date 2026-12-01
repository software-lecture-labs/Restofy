package com.restofy.menu.infrastructure.config;

import com.restofy.menu.application.security.GuestSessionVerifier;
import com.restofy.menu.infrastructure.client.QrGuestSessionVerifiers;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Condition;
import org.springframework.context.annotation.ConditionContext;
import org.springframework.context.annotation.Conditional;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Primary;
import org.springframework.core.type.AnnotatedTypeMetadata;

import java.time.Clock;

/**
 * Connects Menu to QR's guest-session check, but only when Menu's own signing key is configured
 * ({@code MENU_QR_CALLER_PRIVATE_KEY}). Without it nothing changes: the fail-closed default stays and every public menu
 * request is a 404 (ADR-MENU-008). With it, anything wrong in the configuration (the QR address, the key id, the key itself) stops
 * the application at startup with a message that names the setting and never shows a value: a half configured connection
 * is not a silent fallback.
 *
 * <p>The settings: {@code QR_SERVICE_URL} (an existing variable: an HTTPS origin; plain HTTP only for a loopback host),
 * {@code MENU_QR_CALLER_KEY_ID} and {@code MENU_QR_CALLER_PRIVATE_KEY} (Base64 PKCS#8 RSA, at least 2048 bits). QR is given
 * the matching PUBLIC key as {@code QR_MENU_CALLER_PUBLIC_KEYS}. The private key never leaves Menu.
 *
 * <p>Whether the key is configured is decided by {@link PrivateKeyConfigured}, which only asks the {@code Environment} whether
 * the value is empty. The value is never placed inside an expression: a SpEL condition built from it failed to parse when the
 * key contained a quote and echoed the key in the parser's message (PR #55 review).
 */
@Configuration(proxyBeanMethods = false)
class QrGuestVerifierConfiguration {

    @Bean(destroyMethod = "close")
    @Primary
    @Conditional(PrivateKeyConfigured.class)
    GuestSessionVerifier qrGuestSessionVerifier(
            @Value("${restofy.menu.qr.service-url:}") String serviceUrl,
            @Value("${restofy.menu.qr.caller-key-id:}") String keyId,
            @Value("${restofy.menu.qr.caller-private-key:}") String privateKey,
            @Value("${restofy.menu.qr.connect-timeout-ms:2000}") int connectTimeoutMs,
            @Value("${restofy.menu.qr.read-timeout-ms:3000}") int readTimeoutMs) {
        return QrGuestSessionVerifiers.create(Clock.systemUTC(), serviceUrl, keyId, privateKey, connectTimeoutMs, readTimeoutMs);
    }

    /**
     * True when the private key setting has any content. Only emptiness is checked here; whether the content is a usable key
     * is decided (and refused without echoing it) when the verifier is created. Whitespace counts as content on purpose, so a
     * mistyped value stops the application instead of silently leaving the connection off.
     */
    static final class PrivateKeyConfigured implements Condition {

        static final String PROPERTY = "restofy.menu.qr.caller-private-key";

        @Override
        public boolean matches(ConditionContext context, AnnotatedTypeMetadata metadata) {
            String value = context.getEnvironment().getProperty(PROPERTY);
            return value != null && !value.isEmpty();
        }
    }
}
