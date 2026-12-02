package com.restofy.kitchen.infrastructure.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.core.env.Environment;
import org.springframework.web.util.UriComponentsBuilder;

import java.net.URI;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.X509EncodedKeySpec;
import java.time.Duration;
import java.util.Base64;
import java.util.List;

/**
 * How Kitchen verifies the staff session Auth issued. Every value comes from configuration, never from a request.
 *
 * <p>{@code staffPublicKey} (Base64 X.509 RSA public key of Auth's staff JWTs) switches staff authentication on.
 * While it is blank nothing authenticates and every staff request is a 401: no key is guessed or built in. Once it
 * is set, every other value must be usable or the application does not start. {@code serviceUrl} must then be an
 * HTTPS origin except for the restricted internal development HTTP policy. Startup messages name
 * the setting, never its value.
 */
@ConfigurationProperties("restofy.auth")
public record KitchenAuthProperties(String serviceUrl, String staffPublicKey, String issuer, long accessTtlSeconds,
		List<String> allowedOrigins, long connectTimeoutMs, long readTimeoutMs) {

	/**
	 * Auth's staff access token lives at most 300 seconds (less when the session ends sooner), so no larger upper bound
	 * is ever accepted. {@code accessTtlSeconds} is the upper bound Kitchen applies to {@code exp - iat}; it comes from
	 * Auth's shared {@code JWT_ACCESS_TTL_SECONDS}, and a value below Auth's own would refuse valid tokens.
	 */
	public static final long MAX_ACCESS_TTL_SECONDS = 300;
	private static final int MIN_RSA_BITS = 2048;
	private static final String HTTPS = "https";

	public KitchenAuthProperties {
		serviceUrl = strip(serviceUrl);
		staffPublicKey = strip(staffPublicKey);
		issuer = strip(issuer);
		allowedOrigins = allowedOrigins == null ? List.of() : allowedOrigins.stream().map(String::strip)
				.filter(origin -> !origin.isEmpty()).distinct().toList();
		if (!allowedOrigins.stream().allMatch(KitchenAuthProperties::validOrigin)) {
			throw new IllegalStateException("CORS_ALLOWED_ORIGINS must contain explicit http(s) origins only");
		}
		if (!staffPublicKey.isEmpty()) {
			require(!issuer.isEmpty(), "JWT_ISSUER must not be blank while staff authentication is on");
			require(accessTtlSeconds > 0 && accessTtlSeconds <= MAX_ACCESS_TTL_SECONDS,
					"JWT_ACCESS_TTL_SECONDS must be 1 to " + MAX_ACCESS_TTL_SECONDS + " while staff authentication is on");
			require(!allowedOrigins.isEmpty(), "CORS_ALLOWED_ORIGINS must not be empty while staff authentication is on");
			require(connectTimeoutMs > 0 && readTimeoutMs > 0,
					"REST_CLIENT_CONNECT_TIMEOUT_MS and REST_CLIENT_READ_TIMEOUT_MS must be positive");
			parseKey(staffPublicKey);
			validateSessionOrigin(serviceUrl);
		}
	}

	public boolean staffAuthenticationEnabled() {
		return !staffPublicKey.isEmpty();
	}

	/** Only meaningful while staff authentication is on. */
	public RSAPublicKey rsaPublicKey() {
		return parseKey(staffPublicKey);
	}

	/** Auth's session endpoint on the configured HTTPS origin; only meaningful while staff authentication is on. */
	public URI sessionUri() {
		return parseSessionUri(serviceUrl);
	}

	/** ADR-ORTAK-001: allow plain HTTP only for an explicitly enabled development internal origin. */
	public URI sessionUri(Environment environment) {
		URI origin = InternalHttpPolicy.serviceOrigin(environment, serviceUrl, "Auth service");
		return UriComponentsBuilder.fromUri(origin).pathSegment("api", "v1", "auth", "session").build().toUri();
	}

	public Duration connectTimeout() {
		return Duration.ofMillis(connectTimeoutMs);
	}

	public Duration readTimeout() {
		return Duration.ofMillis(readTimeoutMs);
	}

	private static String strip(String value) {
		return value == null ? "" : value.strip();
	}

	private static void require(boolean condition, String message) {
		if (!condition) {
			throw new IllegalStateException(message);
		}
	}

	private static URI parseSessionUri(String base) {
		try {
			URI uri = URI.create(base);
			if (HTTPS.equalsIgnoreCase(uri.getScheme()) && isBareAuthority(uri, "/")) {
				// Auth's existing session endpoint; only the origin is configurable.
				return UriComponentsBuilder.fromUri(uri).replacePath(null)
						.pathSegment("api", "v1", "auth", "session").build().toUri();
			}
		} catch (IllegalArgumentException _) {
			// Configuration values never appear in startup errors.
		}
		throw new IllegalStateException("AUTH_SERVICE_URL must be an HTTPS origin while staff authentication is on");
	}

	private static void validateSessionOrigin(String base) {
		try {
			URI uri = URI.create(base);
			if ((HTTPS.equalsIgnoreCase(uri.getScheme()) || "http".equalsIgnoreCase(uri.getScheme()))
					&& isBareAuthority(uri, "/")) {
				return;
			}
		} catch (IllegalArgumentException _) {
			// Do not reveal the configuration value.
		}
		throw new IllegalStateException("AUTH_SERVICE_URL must be a bare http(s) origin while staff authentication is on");
	}

	private static boolean validOrigin(String origin) {
		try {
			URI uri = URI.create(origin);
			return ("http".equals(uri.getScheme()) || HTTPS.equals(uri.getScheme())) && isBareAuthority(uri, "");
		} catch (IllegalArgumentException _) {
			return false;
		}
	}

	/** A host with an optional valid port and nothing else; {@code trailingPath} is the one extra path allowed. */
	private static boolean isBareAuthority(URI uri, String trailingPath) {
		int port = uri.getPort();
		String path = uri.getRawPath();
		return uri.getHost() != null && (port == -1 || (port > 0 && port <= 65535)) && uri.getRawUserInfo() == null
				&& uri.getRawQuery() == null && uri.getRawFragment() == null
				&& (path.isEmpty() || path.equals(trailingPath));
	}

	private static RSAPublicKey parseKey(String encoded) {
		try {
			var key = KeyFactory.getInstance("RSA")
					.generatePublic(new X509EncodedKeySpec(Base64.getDecoder().decode(encoded)));
			if (key instanceof RSAPublicKey rsa && rsa.getModulus().bitLength() >= MIN_RSA_BITS) {
				return rsa;
			}
		} catch (GeneralSecurityException | IllegalArgumentException _) {
			// Neither key material nor the parsing error is reported.
		}
		throw new IllegalStateException(
				"restofy.auth.staff-public-key must be a Base64 X.509 RSA public key of at least " + MIN_RSA_BITS + " bits");
	}
}
