package com.restofy.kitchen.infrastructure.config;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.mock.env.MockEnvironment;

import java.net.URI;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The tests ADR-ORTAK-001 asks every service to have (1-7 here; 8, the redirect, is in {@code HttpMenuClientTests}). */
class InternalHttpPolicyTests {

	private static MockEnvironment environment(String allowed, String appEnv, String... profiles) {
		MockEnvironment environment = new MockEnvironment();
		if (allowed != null) {
			environment.setProperty(InternalHttpPolicy.ALLOWED_PROPERTY, allowed);
		}
		if (appEnv != null) {
			environment.setProperty(InternalHttpPolicy.ENVIRONMENT_PROPERTY, appEnv);
		}
		environment.setActiveProfiles(profiles);
		return environment;
	}

	private static URI origin(MockEnvironment environment, String address) {
		return InternalHttpPolicy.serviceOrigin(environment, address, "Menu service");
	}

	@Test
	void t1_withTheSettingOffPlainHttpIsRefused() {
		assertThrows(IllegalStateException.class, () -> origin(environment("false", "dev"), "http://menu-service:8080"));
		assertThrows(IllegalStateException.class, () -> origin(environment(null, "dev"), "http://menu-service:8080"));
	}

	@ParameterizedTest
	@ValueSource(strings = { "dev", "local", "test", "DEV" })
	void t2_withTheSettingOnInADevelopmentEnvironmentAComposeNameIsAccepted(String appEnv) {
		assertEquals(URI.create("http://menu-service:8080"), origin(environment("true", appEnv), "http://menu-service:8080/"));
	}

	@Test
	void t3_noDevProfileIsNeededWhenAppEnvIsDev() {
		assertEquals(URI.create("http://menu-service:8080"),
				origin(environment("true", "dev", "kitchen-menu"), "http://menu-service:8080"));
	}

	@Test
	void t4_theSettingOnInProductionStopsTheService() {
		assertThrows(IllegalStateException.class, () -> InternalHttpPolicy.allowed(environment("true", "prod")));
		assertThrows(IllegalStateException.class, () -> InternalHttpPolicy.allowed(environment("true", "production")));
		assertThrows(IllegalStateException.class, () -> InternalHttpPolicy.allowed(environment("true", "dev", "prod")));
		assertThrows(IllegalStateException.class, () -> origin(environment("true", "dev", "production"), "https://menu.example"));
		assertFalse(InternalHttpPolicy.allowed(environment("false", "prod")), "the setting off is fine in production");
	}

	@Test
	void t5_withoutANamedDevelopmentEnvironmentPlainHttpIsRefused() {
		assertThrows(IllegalStateException.class, () -> origin(environment("true", null), "http://menu-service:8080"));
		assertThrows(IllegalStateException.class, () -> origin(environment("true", ""), "http://menu-service:8080"));
		assertThrows(IllegalStateException.class, () -> origin(environment("true", "staging"), "http://menu-service:8080"));
	}

	@ParameterizedTest
	@ValueSource(strings = { "http://10.0.0.5:8080", "http://menu.example.com", "http://192.168.1.10", "http://1menu:8080",
			"http://Menu-Service:8080" })
	void t6_anIpAddressOrADomainNameIsNeverPlainHttp(String address) {
		assertThrows(IllegalStateException.class, () -> origin(environment("true", "dev"), address));
	}

	@ParameterizedTest
	@ValueSource(strings = { "yes", "TRUE ", "1", "" })
	void t7_aValueOtherThanTrueOrFalseStopsTheService(String value) {
		// Surrounding blanks are stripped, but the case still matters ("TRUE" is refused).
		MockEnvironment environment = environment(value, "dev");
		assertThrows(IllegalStateException.class, () -> InternalHttpPolicy.allowed(environment));
	}

	@Test
	void loopbackIsAcceptedAndHttpsAlways() {
		assertEquals(URI.create("http://127.0.0.1:18055"), origin(environment("true", "dev"), "http://127.0.0.1:18055"));
		assertEquals(URI.create("http://localhost:18055"), origin(environment("true", "test"), "http://localhost:18055"));
		assertEquals(URI.create("https://menu.example:8443"), origin(environment("false", null), "https://menu.example:8443"));
	}

	@ParameterizedTest
	@ValueSource(strings = { "https://menu.example/api", "https://user@menu.example", "https://menu.example?x=1",
			"https://menu.example#f", "menu-service:8080", "", "ftp://menu.example", "https://" })
	void onlyABareOriginIsAccepted(String address) {
		IllegalStateException error = assertThrows(IllegalStateException.class, () -> origin(environment("true", "dev"), address));
		assertFalse(!address.isEmpty() && error.getMessage().contains(address), "the address is never reported");
		assertTrue(error.getMessage().contains("Menu service"));
	}
}
