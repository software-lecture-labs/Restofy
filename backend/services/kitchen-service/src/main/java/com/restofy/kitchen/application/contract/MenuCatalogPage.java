package com.restofy.kitchen.application.contract;

import java.util.List;

public record MenuCatalogPage(List<MenuCatalogProduct> items, long totalElements) {
}
