package com.restofy.menu.api.controller;

import com.restofy.menu.api.dto.response.KitchenCatalogResponse;
import com.restofy.menu.application.service.KitchenCatalogService;
import com.restofy.menu.domain.enums.AvailabilityStatus;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Signed Kitchen-only catalogue read. No browser, Admin, guest or Order route is widened. */
@RestController
@RequestMapping("/api/v1/internal/menu/kitchen/catalog")
class KitchenCatalogController {

    private final KitchenCatalogService catalog;

    KitchenCatalogController(KitchenCatalogService catalog) {
        this.catalog = catalog;
    }

    @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
    ResponseEntity<KitchenCatalogResponse> list(@RequestParam(required = false) String name,
            @RequestParam(required = false) AvailabilityStatus status,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        var found = catalog.list(name, status, page, size);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(new KitchenCatalogResponse(
                found.getContent(), found.getTotalElements(), page, size));
    }
}
