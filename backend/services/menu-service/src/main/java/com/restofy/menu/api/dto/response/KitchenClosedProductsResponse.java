package com.restofy.menu.api.dto.response;

import com.restofy.menu.application.service.KitchenClosedProduct;
import com.restofy.menu.application.service.KitchenClosedProductsPage;

import java.util.List;

/** One page of closed products: {@code {"items":[...],"totalElements":0,"page":0,"size":20}}. */
public record KitchenClosedProductsResponse(List<KitchenClosedProduct> items, long totalElements, int page, int size) {

    public static KitchenClosedProductsResponse from(KitchenClosedProductsPage page, int number, int size) {
        return new KitchenClosedProductsResponse(page.items(), page.totalElements(), number, size);
    }
}
