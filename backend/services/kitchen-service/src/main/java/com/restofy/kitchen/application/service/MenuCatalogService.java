package com.restofy.kitchen.application.service;

import com.restofy.kitchen.api.dto.response.PageResponse;
import com.restofy.kitchen.application.contract.MenuCatalogPage;
import com.restofy.kitchen.application.contract.MenuCatalogProduct;
import com.restofy.kitchen.application.port.MenuCatalogPort;
import com.restofy.kitchen.domain.enums.ProductAvailabilityStatus;
import org.springframework.stereotype.Service;
import java.util.UUID;

/** Never caches or fabricates Menu data. An unavailable Menu is a 503, not an empty catalogue. */
@Service
public class MenuCatalogService {
	private final MenuCatalogPort menu;

	public MenuCatalogService(MenuCatalogPort menu) {
		this.menu = menu;
	}

	public PageResponse<MenuCatalogProduct> list(UUID restaurantId, String name, ProductAvailabilityStatus status,
			int page, int size) {
		MenuCatalogPort.Result result;
		try {
			result = menu.list(restaurantId, name, status, page, size);
		} catch (RuntimeException _) {
			throw ProductAvailabilityException.closedListUnavailable(ProductAvailabilityService.PORT_EXCEPTION);
		}
		if (result == null || result.page() == null) {
			throw ProductAvailabilityException.closedListUnavailable(ProductAvailabilityService.safe(
					result == null ? "NO_RESULT" : result.errorCode()));
		}
		MenuCatalogPage found = result.page();
		if (found.items() == null || found.items().size() > size || found.totalElements() < 0
				|| found.items().size() > found.totalElements()
				|| found.items().stream().anyMatch(item -> item == null || item.productId() == null
						|| item.productName() == null || item.productName().isBlank() || item.status() == null
						|| item.changedAt() == null || item.version() < 0
						|| (status != null && item.status() != status))
						|| found.items().stream().map(MenuCatalogProduct::productId).distinct().count() != found.items().size()) {
			throw ProductAvailabilityException.closedListUnavailable(ProductAvailabilityService.INCONSISTENT_RESPONSE);
		}
		long total = found.totalElements();
		return new PageResponse<>(found.items(), page, size, total, (int) ((total + size - 1) / size));
	}
}
