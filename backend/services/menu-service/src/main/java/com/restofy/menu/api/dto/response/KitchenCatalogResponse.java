package com.restofy.menu.api.dto.response;

import com.restofy.menu.application.service.KitchenCatalogProduct;
import java.util.List;

public record KitchenCatalogResponse(List<KitchenCatalogProduct> items, long totalElements, int page, int size) {
}
