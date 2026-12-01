package com.restofy.menu.infrastructure.ratelimit;

import com.restofy.menu.application.ratelimit.RateLimitScope;
import com.restofy.menu.application.ratelimit.RateLimitSubjects;
import com.restofy.menu.application.ratelimit.RateLimiter;
import com.restofy.menu.application.security.AuthenticatedActor;
import com.restofy.menu.application.security.CurrentActorProvider;
import com.restofy.menu.domain.enums.ActorRole;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.web.servlet.HandlerInterceptor;

import java.util.Optional;

/**
 * Counts every management request before it is handled, reads and writes apart (a write is the riskier one and gets the
 * smaller budget). The actor comes from the trusted {@link CurrentActorProvider}, never from a header: it is counted on its
 * own budget, so one user cannot use up the others'. <b>Only an ADMIN is also counted on the restaurant's budget</b>: the
 * management endpoints are ADMIN-only, and the role is checked later, in the service (Spring Security only requires a
 * verified staff member). Counting other roles there would let a WAITER or KITCHEN user, whose requests all end in 403,
 * use up the budget the restaurant's ADMINs need (PR #56 review). Other roles still spend their own per-user budget, so
 * they cannot flood the service either. A user who is over their own budget does not spend the restaurant's. A request
 * with no verified actor is counted against the per-client-address budget, never skipped.
 *
 * <p>This runs after Spring Security, so requests rejected there (no login, a failed CSRF check) are not counted: they
 * cost no database work and are not an authenticated user's doing.
 */
public final class AdminRateLimitInterceptor implements HandlerInterceptor {

    private final RateLimiter limiter;
    private final CurrentActorProvider actors;
    private final ClientAddressResolver addresses;

    public AdminRateLimitInterceptor(RateLimiter limiter, CurrentActorProvider actors, ClientAddressResolver addresses) {
        this.limiter = limiter;
        this.actors = actors;
        this.addresses = addresses;
    }

    /**
     * Always {@code true}: a spent budget is signalled by the exception {@link RateLimiter#require} throws (429 or 503), never by
     * a {@code false} result, because that would end the request with an empty body. {@link HandlerInterceptor#preHandle} must
     * return a boolean, so a constant result is the contract, not a defect.
     */
    @Override
    @SuppressWarnings("java:S3516")
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        boolean read = "GET".equals(request.getMethod()) || "HEAD".equals(request.getMethod());
        Optional<AuthenticatedActor> actor = currentActor();
        if (actor.isEmpty()) {
            limiter.require(RateLimitScope.ADMIN_UNVERIFIED, RateLimitSubjects.peer(addresses.resolve(request)));
            return true;
        }
        AuthenticatedActor verified = actor.get();
        limiter.require(read ? RateLimitScope.ADMIN_READ : RateLimitScope.ADMIN_WRITE,
                RateLimitSubjects.actor(verified.restaurantId(), verified.userId()));
        if (verified.role() == ActorRole.ADMIN) {
            limiter.require(read ? RateLimitScope.ADMIN_RESTAURANT_READ : RateLimitScope.ADMIN_RESTAURANT_WRITE,
                    RateLimitSubjects.restaurant(verified.restaurantId()));
        }
        return true;
    }

    private Optional<AuthenticatedActor> currentActor() {
        try {
            return actors.current();
        } catch (RuntimeException _) {
            return Optional.empty();
        }
    }
}
