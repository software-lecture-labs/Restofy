package com.restofy.kitchen.infrastructure.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.env.Environment;

import java.net.URI;
import java.util.Arrays;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Validates a service-to-service base address read from the environment (ADR-ORTAK-001).
 *
 * <p>HTTPS is always accepted. Plain HTTP is accepted only when all of these hold: {@code INTERNAL_HTTP_ALLOWED=true};
 * {@code APP_ENV} is {@code dev}, {@code local} or {@code test}; no {@code prod}/{@code production} profile is active;
 * and the host is a Compose service name or loopback. The setting turned on in production stops the service instead of
 * being ignored, and any value other than {@code true}/{@code false} stops it too. Errors and the start-up warning name
 * the setting, never a key or a credential. Certificate and host-name checks of HTTPS are never relaxed here.
 *
 * <p>Kitchen applies it to the Menu address. The Auth session address keeps its own HTTPS-only check (#61); adapting it
 * is a separate change.
 */
public final class InternalHttpPolicy {

	/** The environment variable, named in errors and in the start-up warning instead of any value. */
	public static final String SETTING = "INTERNAL_HTTP_ALLOWED";
	static final String ALLOWED_PROPERTY = "restofy.internal-http-allowed";
	static final String ENVIRONMENT_PROPERTY = "restofy.app-env";

	private static final Logger LOG = LoggerFactory.getLogger(InternalHttpPolicy.class);
	private static final Set<String> PRODUCTION_NAMES = Set.of("prod", "production");
	private static final Set<String> DEVELOPMENT_NAMES = Set.of("dev", "local", "test");
	private static final Set<String> LOOPBACK_HOSTS = Set.of("localhost", "127.0.0.1", "[::1]");
	/** A single Compose label. It must start with a letter, so numeric host forms that resolve to an IP never match. */
	private static final Pattern SERVICE_NAME = Pattern.compile("[a-z]([a-z0-9-]*[a-z0-9])?");

	private InternalHttpPolicy() {
	}

	/**
	 * Returns {@code raw} as a validated origin ({@code scheme://host[:port]}, nothing else).
	 *
	 * @param name a short label for errors, for example {@code "Menu service"}; the address itself is never reported
	 * @throws IllegalStateException when the address or the setting is not acceptable, so the service does not start
	 */
	public static URI serviceOrigin(Environment environment, String raw, String name) {
		boolean allowed = allowed(environment);
		URI address;
		try {
			address = URI.create(raw == null ? "" : raw.strip());
		} catch (IllegalArgumentException _) {
			throw new IllegalStateException("Invalid " + name + " address");
		}
		String path = address.getRawPath();
		if (address.getHost() == null || address.getRawUserInfo() != null || address.getRawQuery() != null
				|| address.getRawFragment() != null || (path != null && !path.isEmpty() && !"/".equals(path))) {
			throw new IllegalStateException("Invalid " + name + " address: an origin (scheme, host, optional port) is required");
		}
		URI origin = URI.create(address.getScheme() + "://" + address.getRawAuthority());
		if ("https".equals(address.getScheme())) {
			return origin;
		}
		if (!"http".equals(address.getScheme()) || !allowed || !developmentEnvironment(environment)
				|| !internalHost(address.getHost())) {
			throw new IllegalStateException("Invalid " + name + " address: HTTPS is required (plain HTTP only with "
					+ SETTING + "=true, APP_ENV dev/local/test and a Compose service name or loopback host)");
		}
		LOG.warn("internal_http=ENABLED setting={} service=\"{}\" traffic to this service is plain text on the internal network",
				SETTING, name);
		return origin;
	}

	/**
	 * Reads the setting strictly. Only {@code true} and {@code false} are valid, and {@code true} in a production
	 * environment is refused rather than silently ignored.
	 */
	public static boolean allowed(Environment environment) {
		String value = environment.getProperty(ALLOWED_PROPERTY, "false").strip();
		boolean allowed = switch (value) {
			case "true" -> true;
			case "false" -> false;
			default -> throw new IllegalStateException(SETTING + " must be true or false");
		};
		if (allowed && production(environment)) {
			throw new IllegalStateException(SETTING + "=true is not allowed when APP_ENV or a profile is production");
		}
		return allowed;
	}

	private static boolean production(Environment environment) {
		return PRODUCTION_NAMES.contains(environmentName(environment)) || Arrays.stream(environment.getActiveProfiles())
				.map(profile -> profile.toLowerCase(Locale.ROOT)).anyMatch(PRODUCTION_NAMES::contains);
	}

	/** An unset APP_ENV does not count: the exception needs a named development environment. */
	private static boolean developmentEnvironment(Environment environment) {
		return DEVELOPMENT_NAMES.contains(environmentName(environment)) && !production(environment);
	}

	private static String environmentName(Environment environment) {
		return environment.getProperty(ENVIRONMENT_PROPERTY, "").strip().toLowerCase(Locale.ROOT);
	}

	private static boolean internalHost(String host) {
		return LOOPBACK_HOSTS.contains(host) || SERVICE_NAME.matcher(host).matches();
	}
}
