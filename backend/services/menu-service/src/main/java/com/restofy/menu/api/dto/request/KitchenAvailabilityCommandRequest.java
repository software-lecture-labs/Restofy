package com.restofy.menu.api.dto.request;

import com.restofy.menu.domain.enums.AvailabilityStatus;
import tools.jackson.databind.annotation.JsonDeserialize;

import java.util.UUID;

/**
 * Body of {@code POST /api/v1/internal/menu/kitchen/availability-commands}. There is no restaurant here on purpose: the
 * restaurant is the one in the verified service credential. Whether each value is acceptable is decided by the command
 * service, which answers with one fixed code, so this record validates nothing itself. {@code expectedVersion} is read as
 * a JSON integer only (like every version of the staff API): {@code 1.5}, {@code "1"} or {@code 1e30} are refused, never
 * truncated or converted.
 */
public record KitchenAvailabilityCommandRequest(UUID commandId, UUID productId, AvailabilityStatus targetStatus,
        String reasonCode, String reasonText,
        @JsonDeserialize(using = StrictNumberDeserializers.WholeNumber.class) Long expectedVersion) {
}
