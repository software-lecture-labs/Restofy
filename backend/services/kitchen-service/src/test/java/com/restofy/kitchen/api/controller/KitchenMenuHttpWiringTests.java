package com.restofy.kitchen.api.controller;

import com.sun.net.httpserver.HttpServer;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.NoSuchAlgorithmException;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;

import static com.restofy.kitchen.support.KitchenTestAuth.admin;
import static com.restofy.kitchen.support.KitchenTestAuth.csrf;
import static com.restofy.kitchen.support.KitchenTestAuth.kitchen;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The whole Kitchen application with the REAL Menu adapter switched on by configuration (key id, private key, address),
 * against a local stand-in for Menu's two endpoints. It proves the wiring: the staff endpoint reaches Menu over HTTP with a
 * signature Menu can verify, and Menu's answer is what staff see. It is NOT a test against a running Menu service.
 */
@SpringBootTest
@AutoConfigureMockMvc
class KitchenMenuHttpWiringTests {

	private static final KeyPair KEYS = rsa();
	private static final List<Claims> SIGNED = new CopyOnWriteArrayList<>();
	private static final HttpServer MENU = start();

	@DynamicPropertySource
	static void menu(DynamicPropertyRegistry registry) {
		registry.add("restofy.menu.service-url", () -> "http://127.0.0.1:" + MENU.getAddress().getPort());
		registry.add("restofy.menu.caller-key-id", () -> "kitchen-wiring-1");
		registry.add("restofy.menu.caller-private-key", () -> Base64.getEncoder().encodeToString(KEYS.getPrivate().getEncoded()));
		registry.add("restofy.internal-http-allowed", () -> "true");
		registry.add("restofy.app-env", () -> "test");
	}

	@Autowired
	private MockMvc mvc;
	@Autowired
	private JdbcTemplate jdbc;

	@BeforeEach
	void clear() {
		SIGNED.clear();
	}

	@AfterAll
	static void stop() {
		MENU.stop(0);
	}

	@Test
	void aStaffChangeTravelsSignedToMenuAndMenusReceiptIsTheAnswer() throws Exception {
		UUID restaurant = UUID.randomUUID();
		UUID actor = UUID.randomUUID();
		UUID product = UUID.randomUUID();
		UUID key = UUID.randomUUID();

		mvc.perform(patch("/api/v1/kitchen/products/" + product + "/availability").header("Idempotency-Key", key.toString())
						.contentType("application/json").content("{\"expectedVersion\":0,\"status\":\"OUT_OF_STOCK\",\"reasonCode\":\"SOLD_OUT\"}")
						.with(kitchen(restaurant, actor)).with(csrf()))
				.andExpect(status().isOk()).andExpect(jsonPath("$.outcome").value("APPLIED"))
				.andExpect(jsonPath("$.replayed").value(false)).andExpect(jsonPath("$.version").value(4));

		Claims claims = SIGNED.getFirst();
		assertEquals(restaurant.toString(), claims.get("restaurant_id"), "the restaurant comes from the verified staff member");
		assertEquals(actor.toString(), claims.get("on_behalf_of"));
		assertEquals("CONFIRMED", jdbc.queryForObject(
				"SELECT outcome FROM product_availability_commands WHERE restaurant_id = ? AND command_id = ?", String.class,
				restaurant, key));
	}

	@Test
	void theClosedListIsReadFromMenuForTheStaffMembersRestaurantOnly() throws Exception {
		UUID restaurant = UUID.randomUUID();

		mvc.perform(get("/api/v1/kitchen/products/closed?status=OUT_OF_STOCK&size=5").with(admin(restaurant)))
				.andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(1))
				.andExpect(jsonPath("$.content[0].productName").value("Tavuk Şiş"));

		Claims claims = SIGNED.getFirst();
		assertEquals(restaurant.toString(), claims.get("restaurant_id"));
		assertEquals("/api/v1/internal/menu/kitchen/closed-products?status=OUT_OF_STOCK&page=0&size=5", claims.get("target"));
	}

	/** A stand-in for Menu: verifies Kitchen's signature with the public key, then answers like Menu's contract. */
	private static HttpServer start() {
		try {
			HttpServer server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
			server.setExecutor(Executors.newCachedThreadPool());
			server.createContext("/", exchange -> {
				exchange.getRequestBody().readAllBytes();
				String authorization = exchange.getRequestHeaders().getFirst("Authorization");
				SIGNED.add(Jwts.parser().verifyWith(KEYS.getPublic()).requireAudience("restofy-menu").build()
						.parseSignedClaims(authorization.substring("Service ".length())).getPayload());
				String answer = "GET".equals(exchange.getRequestMethod())
						? "{\"items\":[{\"productId\":\"" + UUID.randomUUID() + "\",\"productName\":\"Tavuk Şiş\",\"status\":\"OUT_OF_STOCK\","
								+ "\"reasonCode\":\"SOLD_OUT\",\"reasonText\":null,\"changedAt\":\"2026-11-29T16:02:11Z\","
								+ "\"changedByUserId\":null,\"version\":4,\"active\":true,\"published\":true}],"
								+ "\"totalElements\":1,\"page\":0,\"size\":5}"
						: "{\"outcome\":\"APPLIED\",\"replayed\":false,\"status\":\"OUT_OF_STOCK\",\"version\":4}";
				byte[] bytes = answer.getBytes(StandardCharsets.UTF_8);
				exchange.getResponseHeaders().add("Content-Type", "application/json");
				exchange.sendResponseHeaders(200, bytes.length);
				try (OutputStream out = exchange.getResponseBody()) {
					out.write(bytes);
				}
			});
			server.start();
			return server;
		} catch (IOException e) {
			throw new IllegalStateException(e);
		}
	}

	private static KeyPair rsa() {
		try {
			KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
			generator.initialize(2048);
			return generator.generateKeyPair();
		} catch (NoSuchAlgorithmException e) {
			throw new IllegalStateException(e);
		}
	}
}
