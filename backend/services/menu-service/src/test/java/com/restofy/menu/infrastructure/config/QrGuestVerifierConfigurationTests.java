package com.restofy.menu.infrastructure.config;

import com.restofy.menu.application.security.GuestSessionVerifier;
import com.restofy.menu.infrastructure.client.QrGuestSessionVerifier;
import io.jsonwebtoken.Jwts;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.util.Base64;

import static org.junit.jupiter.api.Assertions.*;

/**
 * The QR connection is off unless Menu's own key is configured, and a configuration that is wrong stops the application at
 * startup with a message that names the setting and never shows a value.
 */
class QrGuestVerifierConfigurationTests {

    private static final String KEY = Base64.getEncoder().encodeToString(Jwts.SIG.RS256.keyPair().build().getPrivate().getEncoded());

    private final ApplicationContextRunner runner = new ApplicationContextRunner().withUserConfiguration(QrGuestVerifierConfiguration.class);

    private ApplicationContextRunner configured(String url, String keyId, String key) {
        return runner.withPropertyValues("restofy.menu.qr.service-url=" + url, "restofy.menu.qr.caller-key-id=" + keyId,
                "restofy.menu.qr.caller-private-key=" + key);
    }

    private static String failure(org.springframework.boot.test.context.assertj.AssertableApplicationContext context) {
        assertNotNull(context.getStartupFailure());
        Throwable root = context.getStartupFailure();
        StringBuilder all = new StringBuilder();
        for (Throwable t = root; t != null; t = t.getCause()) {
            all.append(t).append('\n');
            for (Throwable suppressed : t.getSuppressed()) {
                all.append(suppressed).append('\n');
            }
        }
        return all.toString();
    }

    @Test
    void withoutAPrivateKeyTheConnectionIsOffAndNothingIsRegistered() {
        runner.run(context -> assertTrue(context.getBeansOfType(GuestSessionVerifier.class).isEmpty()));
        runner.withPropertyValues("restofy.menu.qr.service-url=https://qr.example.org", "restofy.menu.qr.caller-key-id=k")
                .run(context -> assertTrue(context.getBeansOfType(GuestSessionVerifier.class).isEmpty(),
                        "a URL alone connects nothing"));
    }

    @Test
    void aCompleteConfigurationRegistersTheRealVerifier() {
        configured("https://qr.example.org", "menu-key-1", KEY).run(context -> {
            assertNull(context.getStartupFailure());
            assertInstanceOf(QrGuestSessionVerifier.class, context.getBean(GuestSessionVerifier.class));
        });
    }

    @Test
    void plainHttpIsAcceptedOnlyForALoopbackHost() {
        configured("http://localhost:8080", "k", KEY).run(context -> assertNull(context.getStartupFailure()));
        configured("http://127.0.0.1:8080", "k", KEY).run(context -> assertNull(context.getStartupFailure()));
        configured("http://qr-service:8080", "k", KEY).run(context -> assertTrue(failure(context).contains("QR_SERVICE_URL")));
    }

    @Test
    void anUnsafeOrMalformedAddressStopsTheApplicationWithoutEchoingIt() {
        for (String url : new String[] {"", "qr.example.org", "ftp://qr.example.org", "https://user:secret@qr.example.org",
                "https://qr.example.org/path", "https://qr.example.org?x=1", "https://qr.example.org#f", "https://",
                "https://qr.example.org:0", "https://qr.example.org:99999", "http://evil.example.org", "http://localhost.evil.org"}) {
            configured(url, "k", KEY).run(context -> {
                String message = failure(context);
                assertTrue(message.contains("QR_SERVICE_URL"), url + " -> " + message);
                for (String leaked : new String[] {"secret", "evil", "qr.example.org"}) {
                    assertFalse(message.contains(leaked), url + " leaked " + leaked + ": " + message);
                }
            });
        }
    }

    @Test
    void aBadKeyIdStopsTheApplication() {
        for (String keyId : new String[] {"", "a b", "k".repeat(65), "k/../x", "k\nx"}) {
            configured("https://qr.example.org", keyId, KEY).run(context -> assertTrue(failure(context).contains("MENU_QR_CALLER_KEY_ID")));
        }
    }

    /** Asserts a safe startup failure for {@code key}: the setting is named, and neither the value nor a part of it appears. */
    private void refusedWithoutEcho(String key) {
        configured("https://qr.example.org", "k", key).run(context -> {
            String message = failure(context);
            assertTrue(message.contains("MENU_QR_CALLER_PRIVATE_KEY"), "the setting must be named");
            assertFalse(message.contains(key), "the key value must not be echoed");
            String core = key.replace("'", "");
            if (core.length() >= 24) {
                // Any recognisable slice of the key (start, middle, end) counts as a leak too.
                for (String slice : new String[] {core.substring(0, 24), core.substring(core.length() / 2 - 12, core.length() / 2 + 12),
                        core.substring(core.length() - 24)}) {
                    assertFalse(message.contains(slice), "a part of the key value must not be echoed");
                }
            }
            assertFalse(message.contains("SpelParseException") || message.contains("ParseException"),
                    "the key must never reach an expression parser");
        });
    }

    @Test
    void anEmptyPrivateKeyLeavesTheConnectionOffAndStartsNormally() {
        configured("https://qr.example.org", "k", "").run(context -> {
            assertNull(context.getStartupFailure());
            assertTrue(context.getBeansOfType(GuestSessionVerifier.class).isEmpty(), "fail-closed: no verifier without a key");
        });
    }

    @Test
    void anInvalidPrivateKeyStopsTheApplicationWithoutEchoingIt() {
        for (String key : new String[] {"not-base64!!", "AAAA", "MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC-not-a-key"}) {
            refusedWithoutEcho(key);
        }
        String publicOnly = Base64.getEncoder().encodeToString(Jwts.SIG.RS256.keyPair().build().getPublic().getEncoded());
        refusedWithoutEcho(publicOnly);
    }

    @Test
    void aWeakPrivateKeyStopsTheApplicationWithoutEchoingIt() throws Exception {
        KeyPairGenerator weak = KeyPairGenerator.getInstance("RSA");
        weak.initialize(1024);
        KeyPair small = weak.generateKeyPair();
        refusedWithoutEcho(Base64.getEncoder().encodeToString(small.getPrivate().getEncoded()));
    }

    @Test
    void aPrivateKeyWrappedInSingleQuotesStopsTheApplicationWithoutEchoingIt() {
        // Regression (PR #55 review): a quoted value used to break the SpEL condition and print the key in the parse error.
        refusedWithoutEcho("'" + KEY + "'");
    }

    @Test
    void aPrivateKeyWithASingleQuoteInsideStopsTheApplicationWithoutEchoingIt() {
        int middle = KEY.length() / 2;
        refusedWithoutEcho(KEY.substring(0, middle) + "'" + KEY.substring(middle));
        refusedWithoutEcho(KEY.substring(0, middle) + "' + T(java.lang.Runtime).getRuntime() + '" + KEY.substring(middle));
    }

    @Test
    void theConditionOnlyChecksWhetherTheSettingHasContent() {
        runner.withPropertyValues("restofy.menu.qr.service-url=https://qr.example.org", "restofy.menu.qr.caller-key-id=k")
                .run(context -> {
                    assertNull(context.getStartupFailure());
                    assertTrue(context.getBeansOfType(GuestSessionVerifier.class).isEmpty(), "no key setting at all: off");
                });
    }

    @Test
    void theTimeoutsMustBePositive() {
        configured("https://qr.example.org", "k", KEY).withPropertyValues("restofy.menu.qr.connect-timeout-ms=0")
                .run(context -> assertTrue(failure(context).contains("timeouts")));
    }
}
