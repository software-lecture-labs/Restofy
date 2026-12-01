package com.restofy.kitchen.infrastructure.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.PrivateKey;
import java.security.interfaces.RSAPrivateCrtKey;
import java.security.spec.PKCS8EncodedKeySpec;
import java.time.Duration;
import java.util.Base64;
import java.util.regex.Pattern;

/**
 * How Kitchen reaches the Menu service. Every value comes from configuration, never from a request.
 *
 * <p>{@code callerKeyId} and {@code callerPrivateKey} (Kitchen's OWN signing key for Menu, Base64 PKCS#8 RSA of at
 * least 2048 bits) switch the Menu adapter on. While both are blank nothing is sent and every Menu call is reported as
 * {@code MENU_NOT_INTEGRATED}. Once either is set, every value must be usable or the application does not start. Only the
 * matching public key and the key id are given to Menu ({@code MENU_KITCHEN_CALLER_PUBLIC_KEYS}). Start-up messages name
 * the setting, never its value.
 */
@ConfigurationProperties("restofy.menu")
public record KitchenMenuProperties(String serviceUrl, String callerKeyId, String callerPrivateKey, long connectTimeoutMs,
		long readTimeoutMs) {

	private static final int MIN_RSA_BITS = 2048;
	/** The key id travels in the JWT header and must match Menu's map key exactly. */
	private static final Pattern KEY_ID = Pattern.compile("[A-Za-z0-9._-]{1,64}");

	public KitchenMenuProperties {
		serviceUrl = strip(serviceUrl);
		callerKeyId = strip(callerKeyId);
		callerPrivateKey = strip(callerPrivateKey);
	}

	/** Is the Menu adapter switched on? Then {@link #validate()} must pass. */
	public boolean enabled() {
		return !callerKeyId.isEmpty() || !callerPrivateKey.isEmpty();
	}

	/** Checks everything except the address, which {@link InternalHttpPolicy} checks with the runtime environment. */
	public void validate() {
		if (!KEY_ID.matcher(callerKeyId).matches()) {
			throw new IllegalStateException("KITCHEN_MENU_CALLER_KEY_ID must be 1-64 letters, digits, '.', '_' or '-'");
		}
		privateKey();
		if (connectTimeoutMs <= 0 || readTimeoutMs <= 0) {
			throw new IllegalStateException("REST_CLIENT_CONNECT_TIMEOUT_MS and REST_CLIENT_READ_TIMEOUT_MS must be positive");
		}
	}

	public PrivateKey privateKey() {
		try {
			var key = KeyFactory.getInstance("RSA")
					.generatePrivate(new PKCS8EncodedKeySpec(Base64.getDecoder().decode(callerPrivateKey)));
			if (key instanceof RSAPrivateCrtKey rsa && rsa.getModulus().bitLength() >= MIN_RSA_BITS) {
				return rsa;
			}
		} catch (GeneralSecurityException | IllegalArgumentException _) {
			// Neither key material nor the parsing error is reported.
		}
		throw new IllegalStateException(
				"KITCHEN_MENU_CALLER_PRIVATE_KEY must be a Base64 PKCS#8 RSA private key of at least " + MIN_RSA_BITS + " bits");
	}

	public Duration connectTimeout() {
		return Duration.ofMillis(connectTimeoutMs);
	}

	public Duration readTimeout() {
		return Duration.ofMillis(readTimeoutMs);
	}

	/** Never prints the private key. */
	@Override
	public String toString() {
		return "KitchenMenuProperties[enabled=" + enabled() + "]";
	}

	private static String strip(String value) {
		return value == null ? "" : value.strip();
	}
}
