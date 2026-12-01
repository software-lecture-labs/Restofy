package com.restofy.menu.infrastructure.ratelimit;

import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.mock.web.MockHttpServletRequest;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Menu's client address (PR #56 review): X-Forwarded-For is believed only from the configured Gateway address and then read
 * from the right; any other peer, including a direct connection to Menu's port, is identified by its socket address.
 */
class ClientAddressResolverTests {

    private static final String GATEWAY = "10.213.0.10";

    private static ClientAddressResolver resolver(String cidrs) {
        return new ClientAddressResolver(new MockEnvironment().withProperty("restofy.menu.proxy.trusted-cidrs", cidrs));
    }

    private static MockHttpServletRequest from(String peer, String... forwardedFor) {
        var request = new MockHttpServletRequest();
        request.setRemoteAddr(peer);
        for (String value : forwardedFor) {
            request.addHeader("X-Forwarded-For", value);
        }
        return request;
    }

    @Test
    void fromTheGatewayTheAddressTheGatewaySawIsTheClient() {
        var resolver = resolver(GATEWAY + "/32");
        assertTrue(resolver.identifiesClients());
        assertEquals("198.51.100.7", resolver.resolve(from(GATEWAY, "198.51.100.7")));
        // Entries on the left are whatever the client sent before the Gateway: never believed.
        assertEquals("198.51.100.7", resolver.resolve(from(GATEWAY, "1.2.3.4, 198.51.100.7")));
    }

    @Test
    void aDirectConnectionCannotChooseItsAddressWithAHeader() {
        var resolver = resolver(GATEWAY + "/32");
        assertEquals("10.213.0.1", resolver.resolve(from("10.213.0.1", "203.0.113.50")));
        assertEquals("127.0.0.1", resolver.resolve(from("127.0.0.1", "203.0.113.50")));
    }

    @Test
    void withoutATrustedProxyTheHeaderIsIgnored() {
        var resolver = resolver("");
        assertFalse(resolver.identifiesClients());
        assertEquals(GATEWAY, resolver.resolve(from(GATEWAY, "198.51.100.7")));
    }

    @Test
    void forwardedAndXRealIpAreNeverRead() {
        var resolver = resolver(GATEWAY + "/32");
        var request = from(GATEWAY);
        request.addHeader("Forwarded", "for=203.0.113.1");
        request.addHeader("X-Real-IP", "203.0.113.2");
        assertEquals(GATEWAY, resolver.resolve(request));
    }

    @Test
    void malformedOrOversizedHeadersFallBackToTheSocketPeer() {
        var resolver = resolver(GATEWAY + "/32");
        assertEquals(GATEWAY, resolver.resolve(from(GATEWAY, "not-an-ip")));
        assertEquals(GATEWAY, resolver.resolve(from(GATEWAY, "evil.example.org")));
        assertEquals(GATEWAY, resolver.resolve(from(GATEWAY, "1.1.1.1, ".repeat(100) + "2.2.2.2")));
        assertEquals("unknown", resolver.resolve(from("not-an-address")));
    }

    @Test
    void aZeroPrefixOrGarbageStopsStartupWithoutEchoingIt() {
        for (String bad : new String[] {"0.0.0.0/0", "::/0", "10.0.0.0/33", "secret-host", "10.0.0.1/abc"}) {
            var e = assertThrows(IllegalStateException.class, () -> resolver(bad));
            assertTrue(e.getMessage().contains("MENU_TRUSTED_PROXY_CIDRS"));
            assertFalse(e.getMessage().contains(bad));
        }
    }

    @Test
    void containerRewritingOfThePeerIsRefused() {
        MockEnvironment nativeStrategy = new MockEnvironment().withProperty("server.forward-headers-strategy", "NATIVE");
        assertThrows(IllegalStateException.class, () -> new ClientAddressResolver(nativeStrategy));
        MockEnvironment remoteIp = new MockEnvironment().withProperty("server.tomcat.remoteip.remote-ip-header", "x-forwarded-for");
        assertThrows(IllegalStateException.class, () -> new ClientAddressResolver(remoteIp));
    }
}
