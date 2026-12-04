package com.restofy.menu.infrastructure.security;

import com.restofy.menu.support.TestKitchenCredentials;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

/** What Menu trusts about Kitchen: parsing, fail-closed defaults and startup errors that never show a value. */
class KitchenCallerSettingsTests {

    private static final String KEY = TestKitchenCredentials.publicKey(TestKitchenCredentials.newKey());
    private static final UUID RESTAURANT = UUID.fromString("aaaaaaaa-0000-0000-0000-000000000001");

    @Test
    void emptySettingsTrustNobodyAndAuthorizeNothing() {
        var settings = KitchenCallerSettings.parse("", "");
        assertFalse(settings.trustsAnyone());
        assertNull(settings.key("kitchen-1"));
        assertFalse(settings.mayActFor("kitchen-1", RESTAURANT));
        assertFalse(KitchenCallerSettings.parse(null, null).trustsAnyone());
    }

    @Test
    void aKeyWithoutRestaurantEntryActsForNoRestaurant() {
        var settings = KitchenCallerSettings.parse("{\"kitchen-1\":\"" + KEY + "\"}", "");
        assertTrue(settings.trustsAnyone());
        assertNotNull(settings.key("kitchen-1"));
        assertFalse(settings.mayActFor("kitchen-1", RESTAURANT));
    }

    @Test
    void aKeyActsOnlyForItsOwnListedRestaurants() {
        var settings = KitchenCallerSettings.parse("{\"kitchen-1\":\"" + KEY + "\",\"kitchen-2\":\"" + KEY + "\"}",
                "{\"kitchen-1\":[\"" + RESTAURANT + "\"]}");
        assertTrue(settings.mayActFor("kitchen-1", RESTAURANT));
        assertFalse(settings.mayActFor("kitchen-1", UUID.randomUUID()));
        assertFalse(settings.mayActFor("kitchen-2", RESTAURANT));
        assertFalse(settings.mayActFor(null, RESTAURANT));
        assertFalse(settings.mayActFor("*", RESTAURANT));
    }

    @Test
    void wildcardsAreNotRestaurantIds() {
        String keys = "{\"kitchen-1\":\"" + KEY + "\"}";
        assertThrows(IllegalStateException.class, () -> KitchenCallerSettings.parse(keys, "{\"kitchen-1\":[\"*\"]}"));
        assertThrows(IllegalStateException.class, () -> KitchenCallerSettings.parse(keys, "{\"*\":[\"" + RESTAURANT + "\"]}"));
        String upperCase = "{\"kitchen-1\":[\"" + RESTAURANT.toString().toUpperCase() + "\"]}";
        assertThrows(IllegalStateException.class, () -> KitchenCallerSettings.parse(keys, upperCase));
    }

    @Test
    void invalidSettingsStopStartupAndNameOnlyTheSetting() {
        String secretLooking = "not-a-key-SECRET-VALUE";
        for (String keys : new String[] {"{\"kitchen-1\":\"" + secretLooking + "\"}", "[\"" + secretLooking + "\"]",
                "{not json " + secretLooking, "{\"bad id!\":\"" + KEY + "\"}", "{\"kitchen-1\":42}"}) {
            var e = assertThrows(IllegalStateException.class, () -> KitchenCallerSettings.parse(keys, ""));
            assertTrue(e.getMessage().contains("MENU_KITCHEN_CALLER_PUBLIC_KEYS"));
            assertFalse(e.getMessage().contains(secretLooking));
            assertFalse(e.getMessage().contains(KEY));
        }
        String keys = "{\"kitchen-1\":\"" + KEY + "\"}";
        for (String restaurants : new String[] {"{\"unknown-key\":[\"" + RESTAURANT + "\"]}", "{\"kitchen-1\":\"" + RESTAURANT + "\"}",
                "[]", "{broken " + secretLooking}) {
            var e = assertThrows(IllegalStateException.class, () -> KitchenCallerSettings.parse(keys, restaurants));
            assertTrue(e.getMessage().contains("MENU_KITCHEN_CALLER_RESTAURANTS"));
            assertFalse(e.getMessage().contains(secretLooking));
        }
    }

    @Test
    void aKeyIdWrittenTwiceStopsStartupInsteadOfKeepingTheLastOne() {
        String other = TestKitchenCredentials.publicKey(TestKitchenCredentials.newKey());
        var keys = assertThrows(IllegalStateException.class, () -> KitchenCallerSettings.parse(
                "{\"kitchen-1\":\"" + KEY + "\",\"kitchen-1\":\"" + other + "\"}", ""));
        assertTrue(keys.getMessage().contains("MENU_KITCHEN_CALLER_PUBLIC_KEYS"));
        assertFalse(keys.getMessage().contains(KEY) || keys.getMessage().contains(other) || keys.getMessage().contains("kitchen-1"));

        String single = "{\"kitchen-1\":\"" + KEY + "\"}";
        String twice = "{\"kitchen-1\":[\"" + RESTAURANT + "\"],\"kitchen-1\":[\"" + UUID.randomUUID() + "\"]}";
        var restaurants = assertThrows(IllegalStateException.class, () -> KitchenCallerSettings.parse(single, twice));
        assertTrue(restaurants.getMessage().contains("MENU_KITCHEN_CALLER_RESTAURANTS"));
        assertFalse(restaurants.getMessage().contains(RESTAURANT.toString()));
    }

    @Test
    void aKeyShorterThan2048BitsIsRefused() throws Exception {
        var generator = java.security.KeyPairGenerator.getInstance("RSA");
        generator.initialize(1024);
        String weak = java.util.Base64.getEncoder().encodeToString(generator.generateKeyPair().getPublic().getEncoded());
        assertThrows(IllegalStateException.class, () -> KitchenCallerSettings.parse("{\"kitchen-1\":\"" + weak + "\"}", ""));
    }

    @Test
    void toStringNeverShowsKeysOrRestaurants() {
        var settings = KitchenCallerSettings.parse("{\"kitchen-1\":\"" + KEY + "\"}", "{\"kitchen-1\":[\"" + RESTAURANT + "\"]}");
        assertFalse(settings.toString().contains(KEY));
        assertFalse(settings.toString().contains(RESTAURANT.toString()));
        assertFalse(settings.toString().contains("kitchen-1"));
    }
}
