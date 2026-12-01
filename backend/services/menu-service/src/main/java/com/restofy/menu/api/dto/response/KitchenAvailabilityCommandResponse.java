package com.restofy.menu.api.dto.response;

import com.restofy.menu.application.service.KitchenAvailabilityResult;
import com.restofy.menu.domain.enums.AvailabilityStatus;
import com.restofy.menu.domain.enums.CommandOutcome;

/** What an accepted Kitchen command did (HTTP 200): the first receipt when {@code replayed} is true. */
public record KitchenAvailabilityCommandResponse(CommandOutcome outcome, boolean replayed, AvailabilityStatus status,
        long version) {

    public static KitchenAvailabilityCommandResponse from(KitchenAvailabilityResult result) {
        return new KitchenAvailabilityCommandResponse(result.outcome(), result.replayed(), result.status(), result.version());
    }
}
