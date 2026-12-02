package com.restofy.kitchen.infrastructure.client;

import com.restofy.kitchen.application.contract.ClosedProduct;
import com.restofy.kitchen.application.contract.ClosedProductsQuery;
import com.restofy.kitchen.application.contract.MenuAvailabilityCommand;
import com.restofy.kitchen.application.contract.MenuAvailabilityReceipt;
import com.restofy.kitchen.application.contract.MenuCommandOutcome;
import com.restofy.kitchen.application.contract.MenuCatalogProduct;
import com.restofy.kitchen.application.contract.MenuProductAvailability;
import com.restofy.kitchen.application.port.MenuAvailabilityPort.Kind;
import com.restofy.kitchen.application.port.MenuAvailabilityPort.Result;
import com.restofy.kitchen.application.port.MenuClosedProductsPort;
import com.restofy.kitchen.application.port.MenuCatalogPort;
import com.restofy.kitchen.application.port.MenuProductAvailabilityPort;
import com.restofy.kitchen.domain.enums.ProductAvailabilityStatus;
import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpServer;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jws;
import io.jsonwebtoken.Jwts;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * The real HTTP adapter ({@link HttpMenuClient}, Spring RestClient over the JDK client) against a local stand-in that
 * answers like Menu's contract ({@code docs/menu-service/kitchen-http-contract.md}). This is NOT a test against a running
 * Menu service: it proves what Kitchen sends and how it reads every kind of answer.
 */
class HttpMenuClientTests {

	private static final KeyPair KEYS = rsa();
	private static final String KEY_ID = "kitchen-test-1";
	private static final UUID RESTAURANT = UUID.randomUUID();
	private static final UUID STAFF = UUID.randomUUID();
	private static final UUID PRODUCT = UUID.randomUUID();

	private record Received(String method, String uri, Headers headers, byte[] body) {
	}

	private final List<Received> received = new CopyOnWriteArrayList<>();
	private final CountDownLatch release = new CountDownLatch(1);
	private HttpServer server;
	private volatile int status = 200;
	private volatile String answer = "{\"outcome\":\"APPLIED\",\"replayed\":false,\"status\":\"OUT_OF_STOCK\",\"version\":4}";
	private volatile boolean stall;
	private volatile int answerBytes = -1;

	@BeforeEach
	void start() throws IOException {
		server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
		server.setExecutor(Executors.newCachedThreadPool());
		server.createContext("/", exchange -> {
			received.add(new Received(exchange.getRequestMethod(), exchange.getRequestURI().toString(),
					exchange.getRequestHeaders(), exchange.getRequestBody().readAllBytes()));
			if (stall) {
				try {
					release.await(10, TimeUnit.SECONDS);
				} catch (InterruptedException _) {
					Thread.currentThread().interrupt();
				}
			}
			byte[] bytes = answerBytes >= 0 ? "x".repeat(answerBytes).getBytes(StandardCharsets.UTF_8)
					: answer.getBytes(StandardCharsets.UTF_8);
			exchange.getResponseHeaders().add("Content-Type", "application/json");
			if (status / 100 == 3) {
				exchange.getResponseHeaders().add("Location", "/stolen");
			}
			exchange.sendResponseHeaders(status, bytes.length == 0 ? -1 : bytes.length);
			try (OutputStream out = exchange.getResponseBody()) {
				out.write(bytes);
			}
		});
		server.start();
	}

	@AfterEach
	void stop() {
		release.countDown();
		server.stop(0);
	}

	private HttpMenuClient client(int port) {
		return new HttpMenuClient(URI.create("http://127.0.0.1:" + port), new MenuRequestSigner(KEY_ID, KEYS.getPrivate(),
				Clock.systemUTC()), Duration.ofSeconds(2), Duration.ofMillis(700));
	}

	private HttpMenuClient client() {
		return client(server.getAddress().getPort());
	}

	private static MenuAvailabilityCommand command(ProductAvailabilityStatus status, String reasonCode, String reasonText) {
		return new MenuAvailabilityCommand(UUID.randomUUID(), RESTAURANT, PRODUCT, status, reasonCode, reasonText, STAFF, 7L);
	}

	private static MenuAvailabilityCommand close() {
		return command(ProductAvailabilityStatus.OUT_OF_STOCK, "SOLD_OUT", "Tavuk bitti");
	}

	private static Jws<Claims> verify(String authorization) {
		assertTrue(authorization.startsWith("Service "), authorization);
		return Jwts.parser().verifyWith(KEYS.getPublic()).build().parseSignedClaims(authorization.substring("Service ".length()));
	}

	private Received only() {
		assertEquals(1, received.size());
		return received.getFirst();
	}

	// ---- the command request -----------------------------------------------------------------------------------

	@Test
	void aCommandIsTheCanonicalBodySignedForExactlyThisRequest() {
		MenuAvailabilityCommand command = close();

		Result result = client().change(command);

		assertEquals(Kind.CONFIRMED, result.kind());
		Received request = only();
		assertEquals("POST", request.method());
		assertEquals(HttpMenuClient.COMMAND_PATH, request.uri(), "no query string on the command route");
		Map<?, ?> body = JsonMapper.shared().readValue(request.body(), Map.class);
		assertEquals(Set.of("commandId", "productId", "targetStatus", "reasonCode", "reasonText", "expectedVersion"), body.keySet(),
				"no restaurant and no staff member in the body");
		assertEquals(7, body.get("expectedVersion"), "the version the command was decided on (K-2), as a JSON number");
		assertEquals(command.commandId().toString(), body.get("commandId"));
		assertEquals(PRODUCT.toString(), body.get("productId"));
		assertEquals("OUT_OF_STOCK", body.get("targetStatus"));
		assertEquals("SOLD_OUT", body.get("reasonCode"));
		assertEquals("Tavuk bitti", body.get("reasonText"));
		assertEquals(List.of("application/json"), request.headers().get("Content-Type"));
		assertFalse(request.headers().containsKey("Cookie"));
		assertFalse(request.headers().containsKey("Origin"));
		assertFalse(request.headers().containsKey("Content-Encoding"));
		assertEquals(1, request.headers().get("Authorization").size());
	}

	@Test
	void theCommandsTokenBindsThisRestaurantStaffMemberRouteAndBody() {
		client().change(close());

		Received request = only();
		Jws<Claims> token = verify(request.headers().getFirst("Authorization"));
		Claims claims = token.getPayload();
		assertEquals(KEY_ID, token.getHeader().getKeyId());
		assertEquals("RS256", token.getHeader().getAlgorithm());
		assertEquals("restofy-kitchen", claims.getIssuer());
		assertEquals("kitchen-service", claims.getSubject());
		assertEquals(Set.of("restofy-menu"), claims.getAudience());
		assertEquals("service", claims.get("token_type"));
		assertEquals("menu:availability-command", claims.get("scope"));
		assertEquals(RESTAURANT.toString(), claims.get("restaurant_id"));
		assertEquals(STAFF.toString(), claims.get("on_behalf_of"));
		assertEquals("POST", claims.get("method"));
		assertEquals(HttpMenuClient.COMMAND_PATH, claims.get("target"));
		assertEquals(MenuRequestSigner.sha256(request.body()), claims.get("body_sha256"));
		assertEquals(UUID.fromString(claims.getId()).toString(), claims.getId(), "jti is a lower-case canonical UUID");
		assertEquals(claims.getIssuedAt(), claims.getNotBefore());
		assertEquals(30_000, claims.getExpiration().getTime() - claims.getIssuedAt().getTime());
		String payload = new String(Base64.getUrlDecoder().decode(request.headers().getFirst("Authorization").split("\\.")[1]),
				StandardCharsets.UTF_8);
		assertTrue(payload.matches(".*\"iat\":\\d{10}[,}].*"), "iat is written as NumericDate seconds");
	}

	@Test
	void aReopeningWithoutAReasonSendsExplicitNullsAndEveryAttemptHasItsOwnToken() {
		MenuAvailabilityCommand reopen = command(ProductAvailabilityStatus.AVAILABLE, null, null);
		answer = "{\"outcome\":\"NO_CHANGE\",\"replayed\":true,\"status\":\"AVAILABLE\",\"version\":2}";

		client().change(reopen);
		client().change(reopen);

		Map<?, ?> body = JsonMapper.shared().readValue(received.getFirst().body(), Map.class);
		assertTrue(body.containsKey("reasonCode") && body.get("reasonCode") == null);
		assertEquals(received.get(0).body().length, received.get(1).body().length);
		assertEquals(new String(received.get(0).body(), StandardCharsets.UTF_8), new String(received.get(1).body(), StandardCharsets.UTF_8),
				"a repeat sends the same command");
		assertNotEquals(verify(received.get(0).headers().getFirst("Authorization")).getPayload().getId(),
				verify(received.get(1).headers().getFirst("Authorization")).getPayload().getId());
	}

	// ---- reading the receipt -----------------------------------------------------------------------------------

	@ParameterizedTest
	@CsvSource({ "APPLIED,false,OUT_OF_STOCK,4", "NO_CHANGE,false,TEMPORARILY_CLOSED,0", "APPLIED,true,AVAILABLE,9",
			"NO_CHANGE,true,OUT_OF_STOCK,3" })
	void everyReceiptIsReadExactly(String outcome, boolean replayed, String status, long version) {
		answer = "{\"outcome\":\"" + outcome + "\",\"replayed\":" + replayed + ",\"status\":\"" + status + "\",\"version\":"
				+ version + ",\"someFutureField\":1}";

		Result result = client().change(close());

		assertEquals(Kind.CONFIRMED, result.kind());
		assertEquals(new MenuAvailabilityReceipt(MenuCommandOutcome.valueOf(outcome), replayed,
				ProductAvailabilityStatus.valueOf(status), version), result.receipt());
	}

	@ParameterizedTest
	@ValueSource(strings = { "", "not json", "[]", "null", "4", "{}", "{\"outcome\":\"APPLIED\",\"replayed\":false,\"status\":\"OUT_OF_STOCK\"}",
			"{\"outcome\":\"APPLIED\",\"replayed\":\"false\",\"status\":\"OUT_OF_STOCK\",\"version\":4}",
			"{\"outcome\":\"APPLIED\",\"replayed\":false,\"status\":\"OUT_OF_STOCK\",\"version\":\"4\"}",
			"{\"outcome\":\"APPLIED\",\"replayed\":false,\"status\":\"OUT_OF_STOCK\",\"version\":4.5}",
			"{\"outcome\":\"MAYBE\",\"replayed\":false,\"status\":\"OUT_OF_STOCK\",\"version\":4}",
			"{\"outcome\":\"APPLIED\",\"replayed\":false,\"status\":\"GONE\",\"version\":4}" })
	void aSuccessStatusWithoutAReadableReceiptIsAnUnknownOutcome(String body) {
		answer = body;

		Result result = client().change(close());

		assertEquals(Kind.UNAVAILABLE, result.kind());
		assertEquals("INVALID_RECEIPT", result.errorCode());
		assertNull(result.receipt());
	}

	@Test
	void anOversizedAnswerIsNotReadAndIsAnUnknownOutcome() {
		answerBytes = HttpMenuClient.MAX_RESPONSE_BYTES + 10;

		assertEquals("INVALID_RECEIPT", client().change(close()).errorCode());
	}

	// ---- refusals and unknown outcomes ---------------------------------------------------------------------------

	@ParameterizedTest
	@CsvSource({ "400,INVALID_COMMAND,INVALID_COMMAND", "404,PRODUCT_NOT_FOUND,PRODUCT_NOT_FOUND",
			"409,COMMAND_CONFLICT,COMMAND_CONFLICT", "409,VERSION_CONFLICT,VERSION_CONFLICT",
			"409,AVAILABILITY_MISSING,AVAILABILITY_MISSING", "401,CALLER_REFUSED,CALLER_REFUSED", "403,CALLER_REFUSED,CALLER_REFUSED" })
	void onlyTheListedStatusAndCodePairsAreMenusOwnAnswer(int httpStatus, String code, Kind kind) {
		status = httpStatus;
		answer = "{\"status\":" + httpStatus + ",\"title\":\"x\",\"code\":\"" + code + "\"}";

		Result result = client().change(close());

		assertEquals(kind, result.kind());
		assertNull(result.receipt());
		assertEquals(kind != Kind.CALLER_REFUSED, kind.isFinalRejection());
	}

	@ParameterizedTest
	@CsvSource({ "400,MALFORMED_REQUEST,HTTP_400_MALFORMED_REQUEST", "413,REQUEST_TOO_LARGE,HTTP_413_REQUEST_TOO_LARGE",
			"415,,HTTP_415", "500,,HTTP_500", "503,VERSION_CONFLICT,HTTP_503_VERSION_CONFLICT", "404,,HTTP_404",
			"400,PRODUCT_NOT_FOUND,HTTP_400_PRODUCT_NOT_FOUND", "409,INVALID_COMMAND,HTTP_409_INVALID_COMMAND",
			"409,SOMETHING_NEW,HTTP_409_SOMETHING_NEW", "401,,HTTP_401", "302,,HTTP_302" })
	void everythingElseIsAnUnknownOutcomeNeverARefusal(int httpStatus, String code, String expected) {
		status = httpStatus;
		answer = code == null ? "" : "{\"code\":\"" + code + "\"}";

		Result result = client().change(close());

		assertEquals(Kind.UNAVAILABLE, result.kind());
		assertEquals(expected, result.errorCode());
	}

	@ParameterizedTest
	@ValueSource(strings = { "null", "[]", "\"CALLER_REFUSED\"", "{\"code\":4}" })
	void anErrorBodyThatIsNotAnObjectWithACodeCarriesNoCode(String body) {
		status = 403;
		answer = body;

		Result result = client().change(close());

		assertEquals(Kind.UNAVAILABLE, result.kind());
		assertEquals("HTTP_403", result.errorCode());
	}

	@Test
	void aRedirectIsNeverFollowed() {
		status = 307;

		assertEquals(Kind.UNAVAILABLE, client().change(close()).kind());

		assertEquals(1, received.size(), "nothing was sent to the redirect target");
	}

	@Test
	void aSilentMenuIsATimeoutAndAClosedPortATransportFailure() throws IOException {
		stall = true;
		Result slow = client().change(close());
		assertEquals(Kind.UNAVAILABLE, slow.kind());
		assertEquals("MENU_TIMEOUT", slow.errorCode());

		int closed;
		try (ServerSocket socket = new ServerSocket(0, 1, InetAddress.getLoopbackAddress())) {
			closed = socket.getLocalPort();
		}
		Result down = client(closed).change(close());
		assertEquals(Kind.UNAVAILABLE, down.kind());
		assertEquals("MENU_TRANSPORT", down.errorCode());
	}

	// ---- closed products ---------------------------------------------------------------------------------------

	private static final String PAGE = """
			{"items":[{"productId":"%s","productName":"Tavuk Şiş","status":"OUT_OF_STOCK","reasonCode":"SOLD_OUT",
			"reasonText":"Tavuk bitti","changedAt":"2026-11-29T16:02:11.482913Z","changedByUserId":"%s","version":4,
			"active":true,"published":false},{"productId":"%s","productName":null,"status":"TEMPORARILY_CLOSED","reasonCode":"X",
			"reasonText":null,"changedAt":"2026-11-29T15:00:00Z","changedByUserId":null,"version":0,"active":null,"published":null}],
			"totalElements":7,"page":1,"size":2}""";

	@Test
	void theClosedListIsASignedReadOfExactlyTheAskedPageForNobodyInParticular() {
		UUID first = UUID.randomUUID();
		UUID second = UUID.randomUUID();
		answer = PAGE.formatted(first, STAFF, second);
		var query = new ClosedProductsQuery(RESTAURANT,
				EnumSet.of(ProductAvailabilityStatus.TEMPORARILY_CLOSED, ProductAvailabilityStatus.OUT_OF_STOCK), 1, 2);

		MenuClosedProductsPort.Result result = client().list(query);

		Received request = only();
		String target = HttpMenuClient.CLOSED_PRODUCTS_PATH + "?status=OUT_OF_STOCK&status=TEMPORARILY_CLOSED&page=1&size=2";
		assertEquals("GET", request.method());
		assertEquals(target, request.uri());
		assertEquals(0, request.body().length);
		Claims claims = verify(request.headers().getFirst("Authorization")).getPayload();
		assertEquals("menu:closed-products-read", claims.get("scope"));
		assertEquals("GET", claims.get("method"));
		assertEquals(target, claims.get("target"), "the query string is signed as sent");
		assertEquals(MenuRequestSigner.sha256(new byte[0]), claims.get("body_sha256"));
		assertEquals(RESTAURANT.toString(), claims.get("restaurant_id"));
		assertFalse(claims.containsKey("on_behalf_of"), "a read names no staff member");

		assertNull(result.errorCode());
		assertEquals(7, result.page().totalElements());
		assertEquals(List.of(
				new ClosedProduct(first, "Tavuk Şiş", ProductAvailabilityStatus.OUT_OF_STOCK, "SOLD_OUT", "Tavuk bitti",
						Instant.parse("2026-11-29T16:02:11.482913Z"), STAFF, 4, false, true),
				new ClosedProduct(second, null, ProductAvailabilityStatus.TEMPORARILY_CLOSED, "X", null,
						Instant.parse("2026-11-29T15:00:00Z"), null, 0, null, null)), result.page().items());
	}

	@ParameterizedTest
	@ValueSource(strings = { "{}", "not json", "null", "[]", "{\"items\":[],\"totalElements\":0,\"page\":0,\"size\":20}",
			"{\"items\":[],\"totalElements\":0.5,\"page\":1,\"size\":2}", "{\"items\":[],\"totalElements\":\"0\",\"page\":1,\"size\":2}",
			"{\"items\":[{\"productId\":\"9f3c2b1a-0d4e-4f5a-8b6c-7d8e9f0a1b2c\",\"status\":\"OUT_OF_STOCK\",\"changedAt\":\"2026-11-29T15:00:00Z\",\"version\":1.5}],\"totalElements\":1,\"page\":1,\"size\":2}",
			"{\"items\":[],\"totalElements\":0,\"page\":1}", "{\"items\":{},\"totalElements\":0,\"page\":1,\"size\":2}",
			"{\"items\":[{\"productId\":\"x\",\"status\":\"OUT_OF_STOCK\",\"changedAt\":\"2026-11-29T15:00:00Z\",\"version\":1}],\"totalElements\":1,\"page\":1,\"size\":2}",
			"{\"items\":[{\"productId\":\"9f3c2b1a-0d4e-4f5a-8b6c-7d8e9f0a1b2c\",\"status\":\"GONE\",\"changedAt\":\"2026-11-29T15:00:00Z\",\"version\":1}],\"totalElements\":1,\"page\":1,\"size\":2}",
			"{\"items\":[{\"productId\":\"9f3c2b1a-0d4e-4f5a-8b6c-7d8e9f0a1b2c\",\"status\":\"OUT_OF_STOCK\",\"changedAt\":\"yesterday\",\"version\":1}],\"totalElements\":1,\"page\":1,\"size\":2}",
			"{\"items\":[{\"productId\":\"9f3c2b1a-0d4e-4f5a-8b6c-7d8e9f0a1b2c\",\"status\":\"OUT_OF_STOCK\",\"changedAt\":\"2026-11-29T15:00:00Z\"}],\"totalElements\":1,\"page\":1,\"size\":2}",
			"{\"items\":[{\"productId\":\"9f3c2b1a-0d4e-4f5a-8b6c-7d8e9f0a1b2c\",\"status\":\"OUT_OF_STOCK\",\"changedAt\":\"2026-11-29T15:00:00Z\",\"version\":1,\"active\":\"yes\"}],\"totalElements\":1,\"page\":1,\"size\":2}" })
	void aPageThatIsNotTheAnswerToTheQuestionIsNeverPassedOn(String body) {
		answer = body;

		MenuClosedProductsPort.Result result = client().list(new ClosedProductsQuery(RESTAURANT,
				EnumSet.of(ProductAvailabilityStatus.OUT_OF_STOCK), 1, 2));

		assertNull(result.page());
		assertEquals("INVALID_PAGE", result.errorCode());
	}

	@ParameterizedTest
	@CsvSource({ "400,HTTP_400", "401,HTTP_401_CALLER_REFUSED", "403,HTTP_403_CALLER_REFUSED", "500,HTTP_500", "302,HTTP_302" })
	void aFailedReadIsNeverAnEmptyList(int httpStatus, String expected) {
		status = httpStatus;
		answer = httpStatus == 401 || httpStatus == 403 ? "{\"code\":\"CALLER_REFUSED\"}" : "";

		MenuClosedProductsPort.Result result = client().list(new ClosedProductsQuery(RESTAURANT,
				EnumSet.of(ProductAvailabilityStatus.OUT_OF_STOCK), 0, 20));

		assertNull(result.page());
		assertEquals(expected, result.errorCode());
	}

	@Test
	void aSilentMenuOnTheListIsATimeout() {
		stall = true;

		assertEquals("MENU_TIMEOUT", client().list(new ClosedProductsQuery(RESTAURANT,
				EnumSet.of(ProductAvailabilityStatus.OUT_OF_STOCK), 0, 20)).errorCode());
	}

	// ---- Kitchen catalogue ---------------------------------------------------------------------------------------

	@Test
	void catalogReadSignsTheExactSearchAndStatusAndParsesMenuProducts() {
		answer = "{\"items\":[{\"productId\":\"" + PRODUCT + "\",\"productName\":\"Ayran\","
				+ "\"status\":\"AVAILABLE\",\"reasonCode\":null,\"reasonText\":null,"
				+ "\"changedAt\":\"2026-12-02T10:00:00Z\",\"version\":3,\"published\":true}],"
				+ "\"totalElements\":1,\"page\":0,\"size\":20}";

		MenuCatalogPort.Result result = client().listCatalog(RESTAURANT, "Ayr", ProductAvailabilityStatus.AVAILABLE, 0, 20);

		String target = HttpMenuClient.CATALOG_PATH + "?page=0&size=20&name=Ayr&status=AVAILABLE";
		Received request = only();
		assertEquals("GET", request.method());
		assertEquals(target, request.uri());
		assertEquals(0, request.body().length);
		Claims claims = verify(request.headers().getFirst("Authorization")).getPayload();
		assertEquals("menu:catalog-read", claims.get("scope"));
		assertEquals(target, claims.get("target"));
		assertEquals(RESTAURANT.toString(), claims.get("restaurant_id"));
		assertFalse(claims.containsKey("on_behalf_of"));
		assertEquals(List.of(new MenuCatalogProduct(PRODUCT, "Ayran", ProductAvailabilityStatus.AVAILABLE,
				null, null, Instant.parse("2026-12-02T10:00:00Z"), 3, true)), result.page().items());
	}

	@Test
	void catalogReadFailsClosedForAnInvalidBodyOrMenuError() {
		answer = "{\"items\":[],\"totalElements\":0,\"page\":1,\"size\":20}";
		assertEquals("INVALID_PAGE", client().listCatalog(RESTAURANT, null, null, 0, 20).errorCode());
		status = 503;
		answer = "";
		assertEquals("HTTP_503", client().listCatalog(RESTAURANT, null, null, 0, 20).errorCode());
	}

	// ---- one product's current availability (MENU-06) -------------------------------------------------------------

	@Test
	void aProductReadIsASignedGetOfExactlyThisProductForNobodyInParticular() {
		answer = "{\"productId\":\"" + PRODUCT + "\",\"status\":\"AVAILABLE\",\"version\":9}";

		MenuProductAvailabilityPort.Result result = client().read(RESTAURANT, PRODUCT);

		Received request = only();
		String target = HttpMenuClient.PRODUCT_AVAILABILITY_PATH + "?productId=" + PRODUCT;
		assertEquals("GET", request.method());
		assertEquals(target, request.uri());
		assertEquals(0, request.body().length);
		Claims claims = verify(request.headers().getFirst("Authorization")).getPayload();
		assertEquals("menu:product-availability-read", claims.get("scope"));
		assertEquals("GET", claims.get("method"));
		assertEquals(target, claims.get("target"), "the product is signed with the target");
		assertEquals(MenuRequestSigner.sha256(new byte[0]), claims.get("body_sha256"));
		assertEquals(RESTAURANT.toString(), claims.get("restaurant_id"));
		assertFalse(claims.containsKey("on_behalf_of"), "a read names no staff member");

		assertEquals(MenuProductAvailabilityPort.Kind.FOUND, result.kind());
		assertEquals(new MenuProductAvailability(PRODUCT, ProductAvailabilityStatus.AVAILABLE, 9), result.availability());
	}

	@ParameterizedTest
	@CsvSource({ "404,PRODUCT_NOT_FOUND,PRODUCT_NOT_FOUND", "409,AVAILABILITY_MISSING,AVAILABILITY_MISSING" })
	void onlyMenusOwnNotFoundAndMissingRecordAreDefinitiveAnswersOfARead(int httpStatus, String code, String kind) {
		status = httpStatus;
		answer = "{\"code\":\"" + code + "\"}";

		MenuProductAvailabilityPort.Result result = client().read(RESTAURANT, PRODUCT);

		assertEquals(MenuProductAvailabilityPort.Kind.valueOf(kind), result.kind());
		assertNull(result.availability());
	}

	@ParameterizedTest
	@CsvSource({ "404,,HTTP_404", "409,VERSION_CONFLICT,HTTP_409_VERSION_CONFLICT", "400,INVALID_QUERY,HTTP_400_INVALID_QUERY",
			"401,CALLER_REFUSED,HTTP_401_CALLER_REFUSED", "403,CALLER_REFUSED,HTTP_403_CALLER_REFUSED", "500,,HTTP_500",
			"302,,HTTP_302", "200,PRODUCT_NOT_FOUND,INVALID_AVAILABILITY" })
	void everyOtherAnswerOfAReadIsUnknownNeverAState(int httpStatus, String code, String expected) {
		status = httpStatus;
		answer = code == null ? "" : "{\"code\":\"" + code + "\"}";

		MenuProductAvailabilityPort.Result result = client().read(RESTAURANT, PRODUCT);

		assertEquals(MenuProductAvailabilityPort.Kind.UNAVAILABLE, result.kind());
		assertNull(result.availability());
		assertEquals(expected, result.errorCode());
	}

	@ParameterizedTest
	@ValueSource(strings = { "{}", "not json", "null", "[]", "{\"productId\":\"%s\",\"status\":\"AVAILABLE\"}",
			"{\"productId\":\"%s\",\"status\":\"AVAILABLE\",\"version\":1.5}", "{\"productId\":\"%s\",\"status\":\"AVAILABLE\",\"version\":\"1\"}",
			"{\"productId\":\"%s\",\"status\":\"AVAILABLE\",\"version\":-1}", "{\"productId\":\"%s\",\"status\":\"GONE\",\"version\":1}",
			"{\"productId\":\"%s\",\"version\":1}", "{\"status\":\"AVAILABLE\",\"version\":1}",
			"{\"productId\":\"9f3c2b1a-0d4e-4f5a-8b6c-7d8e9f0a1b2c\",\"status\":\"AVAILABLE\",\"version\":1}" })
	void anAnswerThatIsNotAboutThisProductOrNotWellFormedIsNeverPassedOn(String body) {
		answer = body.formatted(PRODUCT);

		MenuProductAvailabilityPort.Result result = client().read(RESTAURANT, PRODUCT);

		assertEquals(MenuProductAvailabilityPort.Kind.UNAVAILABLE, result.kind());
		assertEquals("INVALID_AVAILABILITY", result.errorCode());
	}

	@Test
	void aSilentMenuOnAReadIsATimeout() {
		stall = true;

		assertEquals("MENU_TIMEOUT", client().read(RESTAURANT, PRODUCT).errorCode());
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
