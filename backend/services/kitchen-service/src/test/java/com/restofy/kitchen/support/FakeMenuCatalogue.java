package com.restofy.kitchen.support;

import com.restofy.kitchen.application.contract.ClosedProduct;
import com.restofy.kitchen.application.contract.ClosedProductsPage;
import com.restofy.kitchen.application.contract.ClosedProductsQuery;
import com.restofy.kitchen.application.contract.MenuAvailabilityCommand;
import com.restofy.kitchen.application.contract.MenuAvailabilityReceipt;
import com.restofy.kitchen.application.contract.MenuCommandOutcome;
import com.restofy.kitchen.application.contract.MenuProductAvailability;
import com.restofy.kitchen.application.port.MenuAvailabilityPort;
import com.restofy.kitchen.application.port.MenuClosedProductsPort;
import com.restofy.kitchen.application.port.MenuProductAvailabilityPort;
import com.restofy.kitchen.domain.enums.ProductAvailabilityStatus;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * TEST-ONLY stand-in for the Menu service: a small stateful catalogue that follows what Menu's command handler does
 * today (ADR-MENU-002, {@code KitchenAvailabilityCommandService}): a closure needs a reason code; the product is
 * looked up in the caller's restaurant; an accepted command is stored under (restaurant, command id) and a repeat
 * returns the first receipt with {@code replayed=true}; other content under the same id is a conflict; a refused
 * command leaves no record; the same status and reason is {@code NO_CHANGE}; availability does not depend on whether a
 * product is archived or published; an {@code expectedVersion} that is not the product's version is
 * {@code VERSION_CONFLICT} and leaves no record (K-2). The closed list follows ADR-MENU-007 and the one-product read
 * MENU-06. It is not Menu and has no transport: it
 * proves how Kitchen behaves towards that behaviour, nothing about a running Menu service.
 */
public class FakeMenuCatalogue implements MenuAvailabilityPort, MenuClosedProductsPort, MenuProductAvailabilityPort {

	private static final Instant START = Instant.parse("2026-10-20T08:00:00Z");

	private record Entry(UUID restaurantId, UUID productId, String name, boolean published, boolean active,
			ProductAvailabilityStatus status, String reasonCode, String reasonText, Instant changedAt, UUID changedBy, long version) {
	}

	private record Accepted(MenuAvailabilityCommand command, MenuAvailabilityReceipt receipt) {
	}

	private final Map<UUID, Entry> products = new HashMap<>();
	private final Map<String, Accepted> accepted = new HashMap<>();
	private int clock;
	private boolean reachable = true;
	private boolean loseNextAnswer;
	private int commandCalls;
	private int listCalls;
	private int readCalls;

	/** Simulates a Menu service that cannot be reached (timeout, connection refused): every call is "unknown". */
	public synchronized void setReachable(boolean reachable) {
		this.reachable = reachable;
	}

	/** The next command is handled completely, but its answer never arrives: Kitchen cannot know the outcome. */
	public synchronized void loseNextAnswer() {
		loseNextAnswer = true;
	}

	/** How many commands Kitchen has sent to Menu, reachable or not (a restart must add none). */
	public synchronized int commandCalls() {
		return commandCalls;
	}

	public synchronized int listCalls() {
		return listCalls;
	}

	public synchronized int readCalls() {
		return readCalls;
	}

	/** Adds a catalogue product that is sold (AVAILABLE). */
	public synchronized UUID addProduct(UUID restaurantId, String name, boolean published, boolean active) {
		UUID id = UUID.randomUUID();
		products.put(id, new Entry(restaurantId, id, name, published, active, ProductAvailabilityStatus.AVAILABLE, null, null, null, null, 0L));
		return id;
	}

	public synchronized ProductAvailabilityStatus statusOf(UUID productId) {
		return products.get(productId).status();
	}

	public synchronized long versionOf(UUID productId) {
		return products.get(productId).version();
	}

	@Override
	public synchronized MenuAvailabilityPort.Result change(MenuAvailabilityCommand command) {
		commandCalls++;
		if (!reachable) {
			return MenuAvailabilityPort.Result.unavailable("MENU_DOWN");
		}
		MenuAvailabilityPort.Result result = handle(command);
		if (loseNextAnswer) {
			loseNextAnswer = false;
			return MenuAvailabilityPort.Result.unavailable("TIMEOUT");
		}
		return result;
	}

	private MenuAvailabilityPort.Result handle(MenuAvailabilityCommand command) {
		if (command.targetStatus().isClosed() && command.reasonCode() == null) {
			return refused(MenuAvailabilityPort.Kind.INVALID_COMMAND);
		}
		Entry entry = products.get(command.productId());
		if (entry == null || !entry.restaurantId().equals(command.restaurantId())) {
			return refused(MenuAvailabilityPort.Kind.PRODUCT_NOT_FOUND);
		}
		String key = command.restaurantId() + ":" + command.commandId();
		Accepted earlier = accepted.get(key);
		if (earlier != null) {
			if (!earlier.command().equals(command)) {
				return refused(MenuAvailabilityPort.Kind.COMMAND_CONFLICT);
			}
			MenuAvailabilityReceipt first = earlier.receipt();
			return MenuAvailabilityPort.Result.confirmed(
					new MenuAvailabilityReceipt(first.outcome(), true, first.status(), first.version()));
		}
		if (command.expectedVersion() != null && command.expectedVersion() != entry.version()) {
			return refused(MenuAvailabilityPort.Kind.VERSION_CONFLICT);
		}
		boolean same = entry.status() == command.targetStatus() && Objects.equals(entry.reasonCode(), command.reasonCode())
				&& Objects.equals(entry.reasonText(), command.reasonText());
		long version = entry.version();
		if (!same) {
			version++;
			products.put(entry.productId(), new Entry(entry.restaurantId(), entry.productId(), entry.name(), entry.published(),
					entry.active(), command.targetStatus(), command.reasonCode(), command.reasonText(), START.plusSeconds(++clock),
					command.requestedByUserId(), version));
		}
		MenuAvailabilityReceipt receipt = new MenuAvailabilityReceipt(
				same ? MenuCommandOutcome.NO_CHANGE : MenuCommandOutcome.APPLIED, false, command.targetStatus(), version);
		accepted.put(key, new Accepted(command, receipt));
		return MenuAvailabilityPort.Result.confirmed(receipt);
	}

	private static MenuAvailabilityPort.Result refused(MenuAvailabilityPort.Kind kind) {
		return MenuAvailabilityPort.Result.rejected(kind, kind.name());
	}

	@Override
	public synchronized MenuProductAvailabilityPort.Result read(UUID restaurantId, UUID productId) {
		readCalls++;
		if (!reachable) {
			return MenuProductAvailabilityPort.Result.unavailable("MENU_DOWN");
		}
		Entry entry = products.get(productId);
		if (entry == null || !entry.restaurantId().equals(restaurantId)) {
			return MenuProductAvailabilityPort.Result.refused(MenuProductAvailabilityPort.Kind.PRODUCT_NOT_FOUND);
		}
		return MenuProductAvailabilityPort.Result.found(new MenuProductAvailability(productId, entry.status(), entry.version()));
	}

	@Override
	public synchronized MenuClosedProductsPort.Result list(ClosedProductsQuery query) {
		listCalls++;
		if (!reachable) {
			return MenuClosedProductsPort.Result.unavailable("MENU_DOWN");
		}
		List<Entry> matching = new ArrayList<>(products.values().stream()
				.filter(e -> e.restaurantId().equals(query.restaurantId()) && query.statuses().contains(e.status())).toList());
		matching.sort(Comparator.comparing(Entry::changedAt).reversed().thenComparing(Entry::productId));
		int from = (int) Math.min((long) query.page() * query.size(), matching.size());
		int to = Math.min(from + query.size(), matching.size());
		List<ClosedProduct> items = matching.subList(from, to).stream()
				.map(e -> new ClosedProduct(e.productId(), e.name(), e.status(), e.reasonCode(), e.reasonText(), e.changedAt(),
						e.changedBy(), e.version(), e.published(), e.active()))
				.toList();
		return MenuClosedProductsPort.Result.ok(new ClosedProductsPage(items, matching.size()));
	}
}
