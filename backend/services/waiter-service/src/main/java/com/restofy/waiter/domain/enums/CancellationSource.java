package com.restofy.waiter.domain.enums;

/**
 * Who asked for the cancellation, as Order records it: the guest (CUSTOMER), the Kitchen service, a waiter or the
 * restaurant's administrator. The decision always belongs to Order.
 */
public enum CancellationSource {
    CUSTOMER,
    KITCHEN,
    WAITER,
    ADMIN
}
