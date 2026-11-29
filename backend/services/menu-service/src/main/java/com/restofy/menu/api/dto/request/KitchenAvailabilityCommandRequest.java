package com.restofy.menu.api.dto.request;

import com.restofy.menu.domain.enums.AvailabilityStatus;

import java.util.UUID;

/**
 * Body of {@code POST /api/v1/internal/menu/kitchen/availability-commands}. There is no restaurant here on purpose: the
 * restaurant is the one in the verified service credential. Whether each value is acceptable is decided by the command
 * service, which answers with one fixed code, so this record validates nothing itself.
 */
public record KitchenAvailabilityCommandRequest(UUID commandId, UUID productId, AvailabilityStatus targetStatus,
        String reasonCode, String reasonText, Long expectedVersion) {
}
