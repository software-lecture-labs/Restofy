package com.restofy.menu.application.service;

import com.restofy.menu.application.security.TrustedKitchenCallerProvider;
import com.restofy.menu.domain.entity.ProductSearchTerm;
import com.restofy.menu.domain.enums.AvailabilityStatus;
import com.restofy.menu.domain.exception.InvalidProductException;
import com.restofy.menu.domain.exception.UnauthenticatedException;
import com.restofy.menu.infrastructure.persistence.repository.ProductAvailabilityRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/** A read-only, tenant-scoped catalogue for Kitchen. Menu remains the sole owner of every field. */
@Service
public class KitchenCatalogService {

    private final TrustedKitchenCallerProvider callers;
    private final ProductAvailabilityRepository availabilities;

    public KitchenCatalogService(TrustedKitchenCallerProvider callers, ProductAvailabilityRepository availabilities) {
        this.callers = callers;
        this.availabilities = availabilities;
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Page<KitchenCatalogProduct> list(String rawName, AvailabilityStatus status, int page, int size) {
        var caller = callers.current().orElseThrow(UnauthenticatedException::new);
        if (page < 0 || size < 1 || size > 100 || (long) page * size > Integer.MAX_VALUE) {
            throw new InvalidProductException("Invalid catalogue page or size.");
        }
        String name = ProductSearchTerm.normalize(rawName);
        if (rawName != null && name == null) {
            throw new InvalidProductException("Invalid catalogue search text.");
        }
        String pattern = name == null ? null : "%" + name.toLowerCase(java.util.Locale.ROOT)
                .replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%";
        return availabilities.findKitchenCatalog(caller.restaurantId(), status, pattern, PageRequest.of(page, size));
    }
}
