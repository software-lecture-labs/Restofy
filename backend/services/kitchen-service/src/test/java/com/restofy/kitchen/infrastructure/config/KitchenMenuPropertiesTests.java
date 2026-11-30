package com.restofy.kitchen.infrastructure.config;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.mock.env.MockEnvironment;

import java.security.KeyPairGenerator;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.util.Base64;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The Menu adapter is either fully and validly configured or off; a bad value stops the start-up without echoing it. */
class KitchenMenuPropertiesTests {

	private static final String KEY = privateKey(2048);

	private static KitchenMenuProperties properties(String url, String keyId, String key) {
		return new KitchenMenuProperties(url, keyId, key, 3000, 5000);
	}

	private static MockEnvironment environment() {
		MockEnvironment environment = new MockEnvironment();
		environment.setProperty(InternalHttpPolicy.ALLOWED_PROPERTY, "false");
		return environment;
	}

	private static MenuIntegrationConfiguration.MenuConnection connect(KitchenMenuProperties menu, MockEnvironment environment) {
		return new MenuIntegrationConfiguration().menuConnection(menu, environment, Clock.systemUTC());
	}

	@Test
	void blankMeansOffAndNothingIsBuilt() {
		KitchenMenuProperties off = properties("https://menu.example", " ", null);

		assertFalse(off.enabled());
		assertTrue(connect(off, environment()).client().isEmpty());
	}

	@Test
	void aCompleteConfigurationBuildsTheAdapter() {
		assertTrue(connect(properties("https://menu.example", "kitchen-1", KEY), environment()).client().isPresent());
	}

	@Test
	void halfAConfigurationStopsTheStartUp() {
		assertThrows(IllegalStateException.class, () -> connect(properties("https://menu.example", "kitchen-1", ""), environment()));
		assertThrows(IllegalStateException.class, () -> connect(properties("https://menu.example", "", KEY), environment()));
		assertThrows(IllegalStateException.class, () -> connect(properties("", "kitchen-1", KEY), environment()));
	}

	@ParameterizedTest
	@ValueSource(strings = { "not base64 !!", "AAAA", "short" })
	void anUnusableKeyStopsTheStartUpWithoutEchoingIt(String key) {
		IllegalStateException error = assertThrows(IllegalStateException.class,
				() -> connect(properties("https://menu.example", "kitchen-1", key), environment()));

		assertTrue(error.getMessage().startsWith("KITCHEN_MENU_CALLER_PRIVATE_KEY"));
		assertFalse(error.getMessage().contains(key));
	}

	@Test
	void aKeyShorterThan2048BitsIsRefused() {
		String weak = privateKey(1024);

		IllegalStateException error = assertThrows(IllegalStateException.class,
				() -> connect(properties("https://menu.example", "kitchen-1", weak), environment()));
		assertFalse(error.getMessage().contains(weak));
	}

	@ParameterizedTest
	@ValueSource(strings = { "kitchen 1", "kitchen/1", "ä", "kitchen-key-id-that-is-much-longer-than-the-sixty-four-characters-allowed" })
	void anUnusableKeyIdIsRefused(String keyId) {
		assertThrows(IllegalStateException.class, () -> connect(properties("https://menu.example", keyId, KEY), environment()));
	}

	@Test
	void plainHttpFollowsTheInternalNetworkRule() {
		assertThrows(IllegalStateException.class,
				() -> connect(properties("http://menu-service:8080", "kitchen-1", KEY), environment()));

		MockEnvironment development = environment();
		development.setProperty(InternalHttpPolicy.ALLOWED_PROPERTY, "true");
		development.setProperty(InternalHttpPolicy.ENVIRONMENT_PROPERTY, "dev");
		assertTrue(connect(properties("http://menu-service:8080", "kitchen-1", KEY), development).client().isPresent());
	}

	@Test
	void anInvalidInternalHttpSettingStopsTheStartUpEvenWithoutMenu() {
		MockEnvironment broken = environment();
		broken.setProperty(InternalHttpPolicy.ALLOWED_PROPERTY, "yes");

		assertThrows(IllegalStateException.class, () -> connect(properties("", "", ""), broken));
	}

	@Test
	void theKeyIsNeverPrinted() {
		assertEquals("KitchenMenuProperties[enabled=true]", properties("https://menu.example", "kitchen-1", KEY).toString());
	}

	private static String privateKey(int bits) {
		try {
			KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
			generator.initialize(bits);
			return Base64.getEncoder().encodeToString(generator.generateKeyPair().getPrivate().getEncoded());
		} catch (NoSuchAlgorithmException e) {
			throw new IllegalStateException(e);
		}
	}
}
