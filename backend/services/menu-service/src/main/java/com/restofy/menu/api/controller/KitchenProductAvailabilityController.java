package com.restofy.menu.api.controller;

import com.restofy.menu.application.service.KitchenProductAvailability;
import com.restofy.menu.application.service.KitchenProductAvailabilityService;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/**
 * One product's current availability and version, for the Kitchen service (MENU-06): {@code {"productId", "status",
 * "version"}}. Read only, one restaurant (the verified credential's), never cached. The product is a query parameter so
 * that the route is fixed and the signed {@code target} binds the product: a credential for one product cannot read another.
 */
@RestController
@RequestMapping("/api/v1/internal/menu/kitchen/product-availability")
class KitchenProductAvailabilityController {

    private final KitchenProductAvailabilityService availability;

    KitchenProductAvailabilityController(KitchenProductAvailabilityService availability) {
        this.availability = availability;
    }

    @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
    ResponseEntity<KitchenProductAvailability> read(@RequestParam(name = "productId") UUID productId) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(availability.read(productId));
    }
}
