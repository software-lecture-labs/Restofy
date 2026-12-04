package com.restofy.menu.application.service;

import com.restofy.menu.application.security.TrustedKitchenCaller;
import com.restofy.menu.application.security.TrustedKitchenCallerProvider;
import com.restofy.menu.domain.entity.ProductAvailability;
import com.restofy.menu.domain.exception.InvalidProductException;
import com.restofy.menu.domain.exception.ProductAvailabilityMissingException;
import com.restofy.menu.domain.exception.ProductNotFoundException;
import com.restofy.menu.domain.exception.UnauthenticatedException;
import com.restofy.menu.infrastructure.persistence.repository.ProductAvailabilityRepository;
import com.restofy.menu.infrastructure.persistence.repository.ProductRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

/**
 * Answers the Kitchen service's question "what is this product's availability and its version right now?" (MENU-06), so
 * that a Kitchen command can carry the {@code expectedVersion} of what the staff member saw, for an open product too.
 * Read only, never cached, nothing is changed.
 *
 * <p>Its only HTTP entry point is {@code GET /api/v1/internal/menu/kitchen/product-availability?productId=...}, behind the
 * Kitchen service signature check. The restaurant comes only from the verified caller. The answers follow the command
 * route: an unknown product and another restaurant's product are the same {@link ProductNotFoundException}; a product
 * without an availability record is {@link ProductAvailabilityMissingException}. Archived or unpublished products are read
 * like the command treats them: they exist.
 */
@Service
public class KitchenProductAvailabilityService {

    private final TrustedKitchenCallerProvider callers;
    private final ProductRepository products;
    private final ProductAvailabilityRepository availabilities;

    public KitchenProductAvailabilityService(TrustedKitchenCallerProvider callers, ProductRepository products,
            ProductAvailabilityRepository availabilities) {
        this.callers = callers;
        this.products = products;
        this.availabilities = availabilities;
    }

    @Transactional(readOnly = true)
    public KitchenProductAvailability read(UUID productId) {
        TrustedKitchenCaller caller = callers.current().orElseThrow(UnauthenticatedException::new);
        if (productId == null) {
            throw new InvalidProductException("A product id is required.");
        }
        UUID restaurantId = caller.restaurantId();
        products.findByIdAndRestaurantId(productId, restaurantId).orElseThrow(ProductNotFoundException::new);
        ProductAvailability availability = availabilities.findByRestaurantIdAndProductId(restaurantId, productId)
                .orElseThrow(ProductAvailabilityMissingException::new);
        return new KitchenProductAvailability(productId, availability.getStatus(), availability.getVersion());
    }
}
