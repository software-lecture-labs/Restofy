package com.restofy.menu.application.security;

import java.util.Optional;

/**
 * Source of the verified caller of the current Kitchen request. The production implementation reads only what the
 * Kitchen signature filter verified for THIS request and is fail-closed: with no verified request there is no caller. Do
 * not make this read a header.
 */
public interface TrustedKitchenCallerProvider {

    Optional<TrustedKitchenCaller> current();
}
