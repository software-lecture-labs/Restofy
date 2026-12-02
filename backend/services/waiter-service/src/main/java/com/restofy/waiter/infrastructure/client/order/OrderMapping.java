package com.restofy.waiter.infrastructure.client.order;

import com.restofy.waiter.domain.enums.CancellationSource;
import com.restofy.waiter.domain.enums.CancellationStatus;
import com.restofy.waiter.domain.enums.DeliveryStatus;
import com.restofy.waiter.domain.enums.OptionAction;
import com.restofy.waiter.domain.enums.OrderBusinessStatus;
import com.restofy.waiter.domain.enums.PaymentSummaryStatus;
import com.restofy.waiter.domain.enums.PreparationStatus;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Currency;
import java.util.List;
import java.util.UUID;

/**
 * Turns Order's real answers into Waiter's {@link OrderDto}. The tenant is not part of Order's answers (the
 * caller's restaurant is implied by the staff-authenticated request), so the caller supplies it.
 *
 * <p>Order's fulfillment status carries both the kitchen and the delivery axis of Waiter's model:
 * RECEIVED/PREPARING/READY map to a not yet delivered order, SERVED and COMPLETED to a delivered one. A kitchen
 * READY stays READY after serving (Kitchen's rule), so SERVED and COMPLETED also project to READY. An unknown
 * status is an {@link IllegalArgumentException}, which the client reports as an unusable answer.
 */
final class OrderMapping {

    private static final String SERVED = "SERVED";
    private static final String COMPLETED = "COMPLETED";

    private OrderMapping() {
    }

    /**
     * A list row has no items and no cancellation data. Order's {@code grossMinor} is the order's initial total and
     * {@code currentDueMinor} what is still owed (which also drops with payments), so the cancelled amount cannot be
     * derived from them: it stays unknown (null) instead of a made-up 0, and only the detail says
     * PARTIALLY_CANCELLED.
     */
    static OrderDto fromSummary(UUID restaurantId, OrderWire.Summary row) {
        String currency = row.currency() == null ? "" : row.currency();
        BigDecimal gross = money(row.grossMinor(), currency);
        BigDecimal due = row.currentDueMinor() == null ? gross : money(row.currentDueMinor(), currency);
        Identity identity = new Identity(restaurantId, row.orderId(), row.orderNo(), row.tableId(),
                row.tableSessionId(), row.placedAt(), row.placedAt(), row.servedAt(), row.version());
        return build(identity, row.fulfillmentStatus(), row.paymentStatus(), new Amounts(currency, gross, null, due),
                List.of(), new Cancellations(List.of(), false), false);
    }

    static OrderDto fromDetail(UUID restaurantId, OrderWire.Detail detail, List<OrderWire.Cancellation> cancellations) {
        String currency = detail.currency() == null ? "" : detail.currency();
        BigDecimal original = detail.amounts() == null ? BigDecimal.ZERO : money(detail.amounts().grossMinor(), currency);
        BigDecimal cancelled = money(detail.cancelledGrossMinor(), currency);
        BigDecimal due = detail.currentDueMinor() == null ? original.subtract(cancelled)
                : money(detail.currentDueMinor(), currency);
        List<OrderItemDto> items = detail.items().stream().map(item -> item(item, currency)).toList();
        boolean partly = detail.items().stream().anyMatch(item -> item.cancelledQuantity() > 0);
        Instant asOf = detail.updatedAt() == null ? detail.placedAt() : detail.updatedAt();
        Identity identity = new Identity(restaurantId, detail.orderId(), detail.orderNo(), detail.tableId(),
                detail.tableSessionId(), detail.placedAt(), asOf, detail.servedAt(), detail.version());
        return build(identity, detail.fulfillmentStatus(), detail.paymentStatus(),
                new Amounts(currency, original, cancelled, due), items,
                new Cancellations(cancellations.stream().map(OrderMapping::cancellation).toList(), true), partly);
    }

    /** Who and when: the order's identifiers, the tenant and the instants and version it was read at. */
    private record Identity(UUID restaurantId, UUID id, String orderNo, UUID tableId, UUID sessionId,
                            Instant placedAt, Instant asOf, Instant servedAt, Long version) {
    }

    /** The order's money; {@code cancelled} is null where it cannot be known. */
    private record Amounts(String currency, BigDecimal original, BigDecimal cancelled, BigDecimal payable) {
    }

    /** The cancellations Order reported and whether the list is complete (a summary row has none to report). */
    private record Cancellations(List<CancellationDto> list, boolean known) {
    }

    private static OrderDto build(Identity identity, String fulfillment, String payment, Amounts amounts,
                                  List<OrderItemDto> items, Cancellations cancellations, boolean partiallyCancelled) {
        boolean served = SERVED.equals(fulfillment) || COMPLETED.equals(fulfillment);
        return new OrderDto(identity.id(), identity.restaurantId(), identity.orderNo(), identity.tableId(),
                identity.sessionId(), business(fulfillment, partiallyCancelled),
                served ? DeliveryStatus.SERVED : DeliveryStatus.PENDING, identity.placedAt(), identity.servedAt(),
                new PreparationProjectionDto(preparation(fulfillment), null, null, 0, identity.asOf()),
                payment == null ? null : new PaymentProjectionDto(payment(payment), 0, identity.asOf()),
                amounts.currency(), amounts.original(), amounts.cancelled(), amounts.payable(), items,
                cancellations.list(), cancellations.known(), identity.version());
    }

    private static OrderBusinessStatus business(String fulfillment, boolean partiallyCancelled) {
        return switch (fulfillment) {
            case "CANCELLED" -> OrderBusinessStatus.CANCELLED;
            case COMPLETED -> OrderBusinessStatus.COMPLETED;
            case "RECEIVED", "PREPARING", "READY", SERVED ->
                    partiallyCancelled ? OrderBusinessStatus.PARTIALLY_CANCELLED : OrderBusinessStatus.ACCEPTED;
            default -> throw new IllegalArgumentException("unknown fulfillmentStatus");
        };
    }

    private static PreparationStatus preparation(String fulfillment) {
        return switch (fulfillment) {
            case "RECEIVED" -> PreparationStatus.WAITING;
            case "PREPARING" -> PreparationStatus.PREPARING;
            case "READY", SERVED, COMPLETED -> PreparationStatus.READY;
            case "CANCELLED" -> PreparationStatus.CANCELLED;
            default -> throw new IllegalArgumentException("unknown fulfillmentStatus");
        };
    }

    private static PaymentSummaryStatus payment(String payment) {
        return switch (payment) {
            case "NOT_REQUESTED" -> PaymentSummaryStatus.NOT_PAID;
            case "PENDING" -> PaymentSummaryStatus.PENDING;
            case "PAID" -> PaymentSummaryStatus.PAID;
            default -> PaymentSummaryStatus.UNKNOWN;
        };
    }

    private static OrderItemDto item(OrderWire.Item item, String currency) {
        List<OrderItemOptionDto> options = new ArrayList<>();
        for (OrderWire.Extra extra : item.extras()) {
            options.add(new OrderItemOptionDto(extra.name(), OptionAction.ADD, Math.max(extra.quantity(), 1),
                    money(extra.unitPriceMinor(), currency)));
        }
        for (OrderWire.Removed removed : item.removedIngredients()) {
            options.add(new OrderItemOptionDto(removed.name(), OptionAction.REMOVE, 1, BigDecimal.ZERO));
        }
        return new OrderItemDto(item.orderItemId(), item.productId(), item.name(), item.quantity(),
                item.cancelledQuantity(), money(item.unitGrossMinor(), currency),
                money(item.lineGrossMinor(), currency), item.note(), options);
    }

    /**
     * Order stores every reason code as its own row ({@code code}, no text) and the free text as one more row (no
     * code). All codes are kept in Order's order; the text comes from the row that has one (several texts, which
     * Order does not produce today, are joined by a blank line rather than dropped).
     */
    private static CancellationDto cancellation(OrderWire.Cancellation cancellation) {
        List<String> codes = cancellation.reasons().stream().map(OrderWire.Reason::code)
                .filter(code -> code != null && !code.isBlank()).toList();
        List<String> texts = cancellation.reasons().stream().map(OrderWire.Reason::text)
                .filter(text -> text != null && !text.isBlank()).toList();
        return new CancellationDto(cancellation.cancellationId(), source(cancellation.requestedBy()),
                status(cancellation.status()), codes, texts.isEmpty() ? null : String.join("\n\n", texts),
                cancellation.requestedAt(), cancellation.decidedAt(),
                cancellation.items().stream().map(i -> new CancellationItemDto(i.orderItemId(), i.quantity())).toList());
    }

    /**
     * Order's requesters: a guest, a waiter or the administrator (STAFF), or the Kitchen service. Any other
     * requester is an {@link IllegalArgumentException} (an unusable answer), never silently a customer.
     */
    private static CancellationSource source(OrderWire.Actor actor) {
        if (actor == null || actor.type() == null) throw new IllegalArgumentException("cancellation without requester");
        String role = actor.role();
        return switch (actor.type()) {
            case "GUEST" -> CancellationSource.CUSTOMER;
            case "STAFF" -> switch (role == null ? "" : role) {
                case "WAITER" -> CancellationSource.WAITER;
                case "ADMIN" -> CancellationSource.ADMIN;
                default -> throw new IllegalArgumentException("unknown staff requester role");
            };
            case "SERVICE" -> {
                if ("KITCHEN".equals(role)) yield CancellationSource.KITCHEN;
                throw new IllegalArgumentException("unknown service requester");
            }
            default -> throw new IllegalArgumentException("unknown requester type");
        };
    }

    private static CancellationStatus status(String status) {
        return switch (status) {
            case "REQUESTED" -> CancellationStatus.REQUESTED;
            case "APPLIED" -> CancellationStatus.APPROVED;
            case "REJECTED" -> CancellationStatus.REJECTED;
            default -> throw new IllegalArgumentException("unknown cancellation status");
        };
    }

    /** Minor units to a decimal amount using the currency's own number of decimals (two when unknown). */
    static BigDecimal money(Long minor, String currency) {
        if (minor == null) return BigDecimal.ZERO;
        int digits = 2;
        try {
            digits = Math.max(Currency.getInstance(currency).getDefaultFractionDigits(), 0);
        } catch (IllegalArgumentException _) {
            // unknown or empty currency code: keep two decimals
        }
        return BigDecimal.valueOf(minor, digits);
    }
}
