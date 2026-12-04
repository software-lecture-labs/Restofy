package com.restofy.menu.application.security;

import java.util.Objects;
import java.util.UUID;

/**
 * The verified Kitchen <b>service</b> behind a request: the restaurant it may act in and, when the signed credential names
 * one, the staff member it acts for. It exists only after a trusted mechanism has authenticated the calling service;
 * nothing a client sends in a header, parameter or body can create one. A staff JWT with the KITCHEN role is a person,
 * not the Kitchen service, and never produces this.
 *
 * <p>{@code onBehalfOfUserId} is audit information only (the author recorded for a change): it grants no right. It is
 * mandatory for a command (the command service refuses a caller without it) and optional for a read.
 */
public record TrustedKitchenCaller(UUID restaurantId, UUID onBehalfOfUserId) {

    public TrustedKitchenCaller {
        Objects.requireNonNull(restaurantId, "restaurantId");
    }
}
