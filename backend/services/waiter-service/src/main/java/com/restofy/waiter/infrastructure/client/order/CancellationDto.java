package com.restofy.waiter.infrastructure.client.order;

import com.restofy.waiter.domain.enums.CancellationSource;
import com.restofy.waiter.domain.enums.CancellationStatus;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static com.restofy.waiter.infrastructure.client.Fields.required;
import static com.restofy.waiter.infrastructure.client.Fields.requiredList;

/**
 * One cancellation of an order and its decision. Only Order decides a cancellation. {@code reasonCodes} holds every
 * code Order recorded (in Order's order, possibly empty); {@code reasonText} is the free text, null when none.
 */
public record CancellationDto(UUID id, CancellationSource source, CancellationStatus status, List<String> reasonCodes,
                              String reasonText, Instant requestedAt, Instant decidedAt,
                              List<CancellationItemDto> items) {

    public CancellationDto {
        required(id, "cancellation.id");
        required(source, "cancellation.source");
        required(status, "cancellation.status");
        required(requestedAt, "cancellation.requestedAt");
        reasonCodes = requiredList(reasonCodes, "cancellation.reasonCodes");
        items = requiredList(items, "cancellation.items");
    }
}
