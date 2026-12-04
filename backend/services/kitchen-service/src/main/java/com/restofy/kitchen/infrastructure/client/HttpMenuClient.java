package com.restofy.kitchen.infrastructure.client;

import com.restofy.kitchen.application.contract.ClosedProduct;
import com.restofy.kitchen.application.contract.ClosedProductsPage;
import com.restofy.kitchen.application.contract.ClosedProductsQuery;
import com.restofy.kitchen.application.contract.MenuAvailabilityCommand;
import com.restofy.kitchen.application.contract.MenuAvailabilityReceipt;
import com.restofy.kitchen.application.contract.MenuCatalogPage;
import com.restofy.kitchen.application.contract.MenuCatalogProduct;
import com.restofy.kitchen.application.contract.MenuCommandOutcome;
import com.restofy.kitchen.application.contract.MenuProductAvailability;
import com.restofy.kitchen.application.port.MenuAvailabilityPort;
import com.restofy.kitchen.application.port.MenuCatalogPort;
import com.restofy.kitchen.application.port.MenuAvailabilityPort.Kind;
import com.restofy.kitchen.application.port.MenuClosedProductsPort;
import com.restofy.kitchen.application.port.MenuProductAvailabilityPort;
import com.restofy.kitchen.domain.enums.ProductAvailabilityStatus;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.NestedExceptionUtils;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * The real Kitchen → Menu adapter over HTTP ({@code docs/menu-service/kitchen-http-contract.md}, ADR-MENU-010). Menu stays
 * the only author of availability; this class only carries Kitchen's request and reads Menu's answer.
 *
 * <ul>
 *   <li>Each request is signed for exactly its own restaurant, method, target and body ({@link MenuRequestSigner}); the
 *       restaurant and the staff member are never in the body.</li>
 *   <li>Only the pairs of HTTP status and {@code code} that Menu lists as final are read as a refusal. A timeout, a
 *       connection failure, a redirect (never followed), a 5xx, an unreadable body, an unknown code or a code with the
 *       wrong status is an UNKNOWN outcome: the command may have been applied.</li>
 *   <li>No retry of its own, no cache, no transaction or lock held. Neither the token nor a body is logged.</li>
 * </ul>
 */
public final class HttpMenuClient {

	static final String COMMAND_PATH = menuPath("availability-commands");
	static final String CLOSED_PRODUCTS_PATH = menuPath("closed-products");
	static final String PRODUCT_AVAILABILITY_PATH = menuPath("product-availability");
	static final String CATALOG_PATH = menuPath("catalog");
	private static final String VERSION = "version";
	private static final String PRODUCT_ID = "productId";
	private static final String STATUS = "status";
	private static final String REASON_CODE = "reasonCode";
	private static final String REASON_TEXT = "reasonText";
	private static final String INVALID_PAGE = "INVALID_PAGE";
	static final String COMMAND_SCOPE = "menu:availability-command";
	static final String CLOSED_PRODUCTS_SCOPE = "menu:closed-products-read";
	static final String PRODUCT_AVAILABILITY_SCOPE = "menu:product-availability-read";
	static final String CATALOG_SCOPE = "menu:catalog-read";
	/** Menu's answers are a few hundred bytes; a closed-products page of 100 is far below this. */
	static final int MAX_RESPONSE_BYTES = 256 * 1024;

	private static final Logger log = LoggerFactory.getLogger(HttpMenuClient.class);
	private static final byte[] NO_BODY = new byte[0];
	private static final JsonMapper JSON = JsonMapper.shared();
	private static final Pattern SAFE_CODE = Pattern.compile("[A-Z][A-Z0-9_]{0,39}");
	/** The final refusals of the command route: {@code status:code} → kind (contract §3). */
	private static final Map<String, Kind> REFUSALS = Map.of(
			"400:INVALID_COMMAND", Kind.INVALID_COMMAND,
			"401:CALLER_REFUSED", Kind.CALLER_REFUSED,
			"403:CALLER_REFUSED", Kind.CALLER_REFUSED,
			"404:PRODUCT_NOT_FOUND", Kind.PRODUCT_NOT_FOUND,
			"409:COMMAND_CONFLICT", Kind.COMMAND_CONFLICT,
			"409:VERSION_CONFLICT", Kind.VERSION_CONFLICT,
			"409:AVAILABILITY_MISSING", Kind.AVAILABILITY_MISSING);

	private final RestClient http;
	private final URI origin;
	private final MenuRequestSigner signer;

	public HttpMenuClient(URI origin, MenuRequestSigner signer, Duration connectTimeout, Duration readTimeout) {
		HttpClient client = HttpClient.newBuilder().connectTimeout(connectTimeout).followRedirects(HttpClient.Redirect.NEVER)
				.build();
		JdkClientHttpRequestFactory requests = new JdkClientHttpRequestFactory(client);
		requests.setReadTimeout(readTimeout);
		this.http = RestClient.builder().requestFactory(requests).build();
		this.origin = origin;
		this.signer = signer;
	}

	/** Menu's fixed internal route for Kitchen (contract in PR #50, ADR-MENU-010). */
	private static String menuPath(String endpoint) {
		return "/" + String.join("/", "api", "v1", "internal", "menu", "kitchen", endpoint);
	}

	/** One HTTP answer; {@code body} is {@code null} when it was larger than {@link #MAX_RESPONSE_BYTES}. */
	private record Reply(int status, String body) {
	}

	/** Why no answer could be read at all; becomes the safe error code. */
	private static final class NoAnswer extends Exception {
		private final String code;

		NoAnswer(String code) {
			super(code, null, false, false);
			this.code = code;
		}
	}

	// ---- availability command -----------------------------------------------------------------------------------

	public MenuAvailabilityPort.Result change(MenuAvailabilityCommand command) {
		byte[] body = commandBody(command);
		String authorization = signer.authorization(command.restaurantId(), "POST", COMMAND_PATH, body, COMMAND_SCOPE,
				command.requestedByUserId());
		Reply reply;
		try {
			reply = send(HttpMethod.POST, COMMAND_PATH, body, authorization);
		} catch (NoAnswer e) {
			return MenuAvailabilityPort.Result.unavailable(e.code);
		}
		if (reply.status() == 200) {
			return receipt(reply.body());
		}
		String code = code(reply.body());
		Kind refusal = REFUSALS.get(reply.status() + ":" + code);
		if (refusal == Kind.CALLER_REFUSED) {
			log.warn("Menu did not accept Kitchen as a caller: restaurantId={} status={}", command.restaurantId(), reply.status());
			return new MenuAvailabilityPort.Result(Kind.CALLER_REFUSED, null, "HTTP_" + reply.status() + "_CALLER_REFUSED");
		}
		if (refusal != null) {
			return MenuAvailabilityPort.Result.rejected(refusal, refusal.name());
		}
		return MenuAvailabilityPort.Result.unavailable(unknownAnswer(reply.status(), code));
	}

	/**
	 * Exactly the canonical v1 fields. The command id is Kitchen's Idempotency-Key; the reason is passed on as staff gave
	 * it, {@code null} included (a closing command always has a code, K-1). {@code expectedVersion} is the version the
	 * command was decided on (K-2), the same on every attempt; Menu refuses a stale one as VERSION_CONFLICT.
	 */
	private static byte[] commandBody(MenuAvailabilityCommand command) {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("commandId", command.commandId().toString());
		body.put(PRODUCT_ID, command.productId().toString());
		body.put("targetStatus", command.targetStatus().name());
		body.put(REASON_CODE, command.reasonCode());
		body.put(REASON_TEXT, command.reasonText());
		body.put("expectedVersion", command.expectedVersion());
		return JSON.writeValueAsBytes(body);
	}

	private static MenuAvailabilityPort.Result receipt(String body) {
		try {
			Map<?, ?> json = object(body);
			Object version = json.get(VERSION);
			if (!(json.get("outcome") instanceof String outcome) || !(json.get("replayed") instanceof Boolean replayed)
					|| !(json.get(STATUS) instanceof String status) || !whole(version)) {
				return MenuAvailabilityPort.Result.unavailable("INVALID_RECEIPT");
			}
			return MenuAvailabilityPort.Result.confirmed(new MenuAvailabilityReceipt(MenuCommandOutcome.valueOf(outcome),
					replayed, ProductAvailabilityStatus.valueOf(status), ((Number) version).longValue()));
		} catch (IllegalArgumentException | JacksonException _) {
			return MenuAvailabilityPort.Result.unavailable("INVALID_RECEIPT");
		}
	}

	// ---- closed products -----------------------------------------------------------------------------------------

	public MenuClosedProductsPort.Result list(ClosedProductsQuery query) {
		String target = CLOSED_PRODUCTS_PATH + "?" + query.statuses().stream().map(Enum::name).sorted()
				.map(status -> "status=" + status).collect(Collectors.joining("&")) + "&page=" + query.page() + "&size=" + query.size();
		// A read is made for nobody in particular: Menu does not require a staff member here.
		String authorization = signer.authorization(query.restaurantId(), "GET", target, NO_BODY, CLOSED_PRODUCTS_SCOPE, null);
		Reply reply;
		try {
			reply = send(HttpMethod.GET, target, null, authorization);
		} catch (NoAnswer e) {
			return MenuClosedProductsPort.Result.unavailable(e.code);
		}
		if (reply.status() != 200) {
			return MenuClosedProductsPort.Result.unavailable(unknownAnswer(reply.status(), code(reply.body())));
		}
		try {
			return MenuClosedProductsPort.Result.ok(page(query, reply.body()));
		} catch (IllegalArgumentException | DateTimeParseException | JacksonException _) {
			return MenuClosedProductsPort.Result.unavailable(INVALID_PAGE);
		}
	}

	/** Menu's page, read strictly: it must echo the page and size that were asked for. */
	private static ClosedProductsPage page(ClosedProductsQuery query, String body) {
		Map<?, ?> json = object(body);
		Object totalElements = json.get("totalElements");
		if (!(json.get("items") instanceof List<?> items) || !whole(totalElements)
				|| !Integer.valueOf(query.page()).equals(json.get("page")) || !Integer.valueOf(query.size()).equals(json.get("size"))) {
			throw new IllegalArgumentException("not a page of the query");
		}
		List<ClosedProduct> products = new ArrayList<>();
		for (Object element : items) {
			if (!(element instanceof Map<?, ?> item) || !whole(item.get(VERSION))) {
				throw new IllegalArgumentException("not a closed product");
			}
			products.add(new ClosedProduct(UUID.fromString(text(item, PRODUCT_ID, true)), text(item, "productName", false),
					ProductAvailabilityStatus.valueOf(text(item, STATUS, true)), text(item, REASON_CODE, false),
					text(item, REASON_TEXT, false), Instant.parse(text(item, "changedAt", true)),
					uuidOrNull(text(item, "changedByUserId", false)), ((Number) item.get(VERSION)).longValue(), flag(item, "published"),
					flag(item, "active")));
		}
		return new ClosedProductsPage(products, ((Number) totalElements).longValue());
	}

	private static String text(Map<?, ?> item, String field, boolean required) {
		Object value = item.get(field);
		if (value == null && !required) {
			return null;
		}
		if (value instanceof String string) {
			return string;
		}
		throw new IllegalArgumentException(field);
	}

	private static UUID uuidOrNull(String value) {
		return value == null ? null : UUID.fromString(value);
	}

	private static Boolean flag(Map<?, ?> item, String field) {
		Object value = item.get(field);
		if (value == null || value instanceof Boolean) {
			return (Boolean) value;
		}
		throw new IllegalArgumentException(field);
	}

	// ---- one product's current availability (MENU-06) -------------------------------------------------------------

	/** The active product catalogue is a separate read scope; no command or staff credential is reused. */
	public MenuCatalogPort.Result listCatalog(UUID restaurantId, String name, ProductAvailabilityStatus status,
			int page, int size) {
		String target = CATALOG_PATH + "?page=" + page + "&size=" + size
				+ (name == null ? "" : "&name=" + URLEncoder.encode(name, StandardCharsets.UTF_8))
				+ (status == null ? "" : "&status=" + status.name());
		String authorization = signer.authorization(restaurantId, "GET", target, NO_BODY, CATALOG_SCOPE, null);
		Reply reply;
		try {
			reply = send(HttpMethod.GET, target, null, authorization);
		} catch (NoAnswer e) {
			return MenuCatalogPort.Result.unavailable(e.code);
		}
		if (reply.status() != 200) {
			return MenuCatalogPort.Result.unavailable(unknownAnswer(reply.status(), code(reply.body())));
		}
		try {
			Map<?, ?> json = object(reply.body());
			Object total = json.get("totalElements");
			if (!(json.get("items") instanceof List<?> items) || !whole(total)
					|| !Integer.valueOf(page).equals(json.get("page")) || !Integer.valueOf(size).equals(json.get("size"))) {
				return MenuCatalogPort.Result.unavailable(INVALID_PAGE);
			}
			List<MenuCatalogProduct> products = new ArrayList<>();
			for (Object element : items) {
				if (!(element instanceof Map<?, ?> item) || !whole(item.get(VERSION))
						|| !(item.get("published") instanceof Boolean published)) {
					return MenuCatalogPort.Result.unavailable(INVALID_PAGE);
				}
				products.add(new MenuCatalogProduct(UUID.fromString(text(item, PRODUCT_ID, true)),
						text(item, "productName", true), ProductAvailabilityStatus.valueOf(text(item, STATUS, true)),
						text(item, REASON_CODE, false), text(item, REASON_TEXT, false),
						Instant.parse(text(item, "changedAt", true)), ((Number) item.get(VERSION)).longValue(), published));
			}
			return MenuCatalogPort.Result.ok(new MenuCatalogPage(products, ((Number) total).longValue()));
		} catch (IllegalArgumentException | DateTimeParseException | JacksonException _) {
			return MenuCatalogPort.Result.unavailable(INVALID_PAGE);
		}
	}

	/**
	 * The product's current status and availability version. Only {@code 404 PRODUCT_NOT_FOUND} and
	 * {@code 409 AVAILABILITY_MISSING} are definitive; every other non-200 answer, and a 200 that does not name the asked
	 * product with a known status and a whole, non-negative version, is "Menu could not be asked".
	 */
	public MenuProductAvailabilityPort.Result read(UUID restaurantId, UUID productId) {
		String target = PRODUCT_AVAILABILITY_PATH + "?productId=" + productId;
		// A read is made for nobody in particular: Menu does not require a staff member here.
		String authorization = signer.authorization(restaurantId, "GET", target, NO_BODY, PRODUCT_AVAILABILITY_SCOPE, null);
		Reply reply;
		try {
			reply = send(HttpMethod.GET, target, null, authorization);
		} catch (NoAnswer e) {
			return MenuProductAvailabilityPort.Result.unavailable(e.code);
		}
		if (reply.status() != 200) {
			String code = code(reply.body());
			if (reply.status() == 404 && "PRODUCT_NOT_FOUND".equals(code)) {
				return MenuProductAvailabilityPort.Result.refused(MenuProductAvailabilityPort.Kind.PRODUCT_NOT_FOUND);
			}
			if (reply.status() == 409 && "AVAILABILITY_MISSING".equals(code)) {
				return MenuProductAvailabilityPort.Result.refused(MenuProductAvailabilityPort.Kind.AVAILABILITY_MISSING);
			}
			return MenuProductAvailabilityPort.Result.unavailable(unknownAnswer(reply.status(), code));
		}
		try {
			Map<?, ?> json = object(reply.body());
			Object version = json.get(VERSION);
			if (!productId.toString().equals(json.get(PRODUCT_ID)) || !whole(version) || ((Number) version).longValue() < 0) {
				return MenuProductAvailabilityPort.Result.unavailable("INVALID_AVAILABILITY");
			}
			return MenuProductAvailabilityPort.Result.found(new MenuProductAvailability(productId,
					ProductAvailabilityStatus.valueOf(text(json, STATUS, true)), ((Number) version).longValue()));
		} catch (IllegalArgumentException | JacksonException _) {
			return MenuProductAvailabilityPort.Result.unavailable("INVALID_AVAILABILITY");
		}
	}

	// ---- transport -----------------------------------------------------------------------------------------------

	private Reply send(HttpMethod method, String target, byte[] body, String authorization) throws NoAnswer {
		try {
			RestClient.RequestBodySpec request = http.method(method).uri(URI.create(origin + target))
					.header(HttpHeaders.AUTHORIZATION, authorization).accept(MediaType.APPLICATION_JSON);
			if (body != null) {
				request.contentType(MediaType.APPLICATION_JSON).body(body);
			}
			return request.exchange((req, res) -> new Reply(res.getStatusCode().value(), bounded(res.getBody())), true);
		} catch (RestClientException e) {
			throw new NoAnswer(NestedExceptionUtils.getMostSpecificCause(e) instanceof HttpTimeoutException
					? "MENU_TIMEOUT" : "MENU_TRANSPORT");
		}
	}

	/** The answer as UTF-8 text (Menu answers JSON), or {@code null} when it is larger than {@link #MAX_RESPONSE_BYTES}. */
	private static String bounded(InputStream in) throws IOException {
		byte[] bytes = in.readNBytes(MAX_RESPONSE_BYTES + 1);
		return bytes.length > MAX_RESPONSE_BYTES ? null : new String(bytes, StandardCharsets.UTF_8);
	}

	private static Map<?, ?> object(String body) {
		if (body == null || body.isEmpty()) {
			throw new IllegalArgumentException("no body");
		}
		if (!(JSON.readValue(body, Object.class) instanceof Map<?, ?> json)) {
			throw new IllegalArgumentException("not a JSON object");
		}
		return json;
	}

	/** A whole number as Menu writes one; {@code 4.7} or {@code "4"} is not. */
	private static boolean whole(Object value) {
		return value instanceof Integer || value instanceof Long;
	}

	/** The {@code code} of an error body, or {@code null} when there is none or it is not a well-formed code. */
	private static String code(String body) {
		try {
			return object(body).get("code") instanceof String code && SAFE_CODE.matcher(code).matches() ? code : null;
		} catch (IllegalArgumentException | JacksonException _) {
			return null;
		}
	}

	private static String unknownAnswer(int status, String code) {
		return "HTTP_" + status + (code == null ? "" : "_" + code);
	}
}
