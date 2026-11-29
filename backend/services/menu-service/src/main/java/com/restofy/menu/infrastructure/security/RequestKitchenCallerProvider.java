package com.restofy.menu.infrastructure.security;

import com.restofy.menu.application.security.TrustedKitchenCaller;
import com.restofy.menu.application.security.TrustedKitchenCallerProvider;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.util.Optional;

/**
 * The production {@link TrustedKitchenCallerProvider}: the Kitchen service the signature filter verified for the CURRENT
 * request (its key, a restaurant that key is authorized for, the same restaurant in the signed credential). The filter records
 * it as a server-side request attribute; a client cannot: request attributes are not headers, cookies or parameters, and only
 * {@link KitchenCallerFilter} writes this one. Outside such a request, or when the filter refused it, there is no caller and
 * every call is unauthenticated (fail-closed). Reading it is memory access only.
 */
@Component
class RequestKitchenCallerProvider implements TrustedKitchenCallerProvider {

    private static final String ATTRIBUTE = RequestKitchenCallerProvider.class.getName() + ".caller";

    static void bind(HttpServletRequest request, TrustedKitchenCaller caller) {
        request.setAttribute(ATTRIBUTE, caller);
    }

    @Override
    public Optional<TrustedKitchenCaller> current() {
        if (RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attributes
                && attributes.getAttribute(ATTRIBUTE, RequestAttributes.SCOPE_REQUEST) instanceof TrustedKitchenCaller caller) {
            return Optional.of(caller);
        }
        return Optional.empty();
    }
}
