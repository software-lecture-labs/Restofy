package com.restofy.kitchen.application.port;

import com.restofy.kitchen.application.contract.MenuCatalogPage;
import com.restofy.kitchen.domain.enums.ProductAvailabilityStatus;
import java.util.UUID;

public interface MenuCatalogPort {
	Result list(UUID restaurantId, String name, ProductAvailabilityStatus status, int page, int size);

	record Result(MenuCatalogPage page, String errorCode) {
		public static Result ok(MenuCatalogPage page) { return new Result(page, null); }
		public static Result unavailable(String code) { return new Result(null, code); }
	}
}
