package com.restofy.menu.api.controller;

import com.restofy.menu.api.dto.request.KitchenAvailabilityCommandRequest;
import com.restofy.menu.api.dto.response.KitchenAvailabilityCommandResponse;
import com.restofy.menu.application.service.KitchenAvailabilityCommand;
import com.restofy.menu.application.service.KitchenAvailabilityCommandService;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Kitchen's availability command. Reachable only through the Kitchen service signature chain; the restaurant and the author
 * come from the verified credential, never from this body. The service runs in ONE transaction that is committed before
 * this method returns, so a 200 is only ever sent for a command that is durably recorded. The controller itself is not
 * transactional on purpose.
 */
@RestController
@RequestMapping("/api/v1/internal/menu/kitchen/availability-commands")
class KitchenAvailabilityController {

    private final KitchenAvailabilityCommandService commands;

    KitchenAvailabilityController(KitchenAvailabilityCommandService commands) {
        this.commands = commands;
    }

    @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    ResponseEntity<KitchenAvailabilityCommandResponse> handle(@RequestBody KitchenAvailabilityCommandRequest body) {
        var result = commands.handle(new KitchenAvailabilityCommand(body.commandId(), body.productId(), body.targetStatus(),
                body.reasonCode(), body.reasonText(), body.expectedVersion()));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(KitchenAvailabilityCommandResponse.from(result));
    }
}
