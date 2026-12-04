package com.restofy.menu.api.controller;

import com.restofy.menu.api.dto.response.KitchenClosedProductsResponse;
import com.restofy.menu.application.service.KitchenClosedProductsService;
import com.restofy.menu.domain.enums.AvailabilityStatus;
import com.restofy.menu.domain.exception.InvalidProductException;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * The products Menu currently has closed, for the Kitchen service. Read only, one restaurant (the verified credential's),
 * never cached. {@code status} may be repeated or comma separated (OUT_OF_STOCK, TEMPORARILY_CLOSED; both when absent).
 * The signed {@code target} of the request includes this query string, so filters and paging cannot be swapped by a third
 * party. The page size is bounded by the service.
 */
@RestController
@RequestMapping("/api/v1/internal/menu/kitchen/closed-products")
class KitchenClosedProductsController {

    private static final List<AvailabilityStatus> ALL_CLOSED = List.of(AvailabilityStatus.OUT_OF_STOCK,
            AvailabilityStatus.TEMPORARILY_CLOSED);
    private static final int DEFAULT_SIZE = 20;

    private final KitchenClosedProductsService closedProducts;

    KitchenClosedProductsController(KitchenClosedProductsService closedProducts) {
        this.closedProducts = closedProducts;
    }

    @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
    ResponseEntity<KitchenClosedProductsResponse> list(@RequestParam(name = "status", required = false) List<AvailabilityStatus> status,
            @RequestParam(name = "page", defaultValue = "0") int page,
            @RequestParam(name = "size", defaultValue = "" + DEFAULT_SIZE) int size, HttpServletRequest request) {
        boolean named = request.getParameterMap().containsKey("status");
        if (named && (status == null || status.isEmpty())) {
            // "status=" is a filter that names nothing: refused, not silently widened to every closed status.
            throw new InvalidProductException("At least one closed status is required.");
        }
        var result = closedProducts.list(named ? status : ALL_CLOSED, page, size);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(KitchenClosedProductsResponse.from(result, page, size));
    }
}
