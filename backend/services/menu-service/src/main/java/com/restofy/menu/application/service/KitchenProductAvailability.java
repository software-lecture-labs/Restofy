package com.restofy.menu.application.service;

import com.restofy.menu.domain.enums.AvailabilityStatus;

import java.util.UUID;

/**
 * One product's current availability as Menu records it, for the Kitchen service (MENU-06). {@code version} is the
 * availability version a command's {@code expectedVersion} is compared with; nothing else is exposed.
 */
public record KitchenProductAvailability(UUID productId, AvailabilityStatus status, long version) {
}
