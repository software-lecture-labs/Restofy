package com.restofy.waiter.infrastructure.ratelimit;

import com.restofy.waiter.domain.exception.RateLimitUnavailableException;
import com.restofy.waiter.domain.exception.RateLimitedException;
import com.restofy.waiter.infrastructure.config.WaiterRateLimitProperties.Operation;
import com.restofy.waiter.infrastructure.security.AuthenticatedGuest;
import com.restofy.waiter.infrastructure.security.AuthenticatedStaff;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpMethod;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.security.web.util.matcher.OrRequestMatcher;
import org.springframework.security.web.util.matcher.RequestMatcher;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerExceptionResolver;

import java.io.IOException;
import java.util.List;

/**
 * Counts each authorised request of the Waiter API in the budget of its route. It runs after authorization, so
 * only verified identities open a bucket: an anonymous or forbidden request is refused before it costs a counter.
 *
 * <p>Not counted here, on purpose: the close, cleaned and serve commands. Their services count only a new
 * command, so the repeat of a command whose answer was lost (same Idempotency-Key) is never refused by a limit;
 * together with the separate {@link Operation#COMMAND_STATUS} budget and the background reconciler (no HTTP)
 * this keeps an open close or serve resolvable at all times.
 */
public final class RequestRateLimitFilter extends OncePerRequestFilter {

    private static final PathPatternRequestMatcher.Builder PATHS = PathPatternRequestMatcher.withDefaults();
    private static final String CALLS = "/api/v1/waiters/calls";
    private static final String TABLES = "/api/v1/waiters/tables";
    private static final String ORDERS = "/api/v1/waiters/orders";

    private static final List<Route> ROUTES = List.of(
            new Route(Operation.GUEST_CALL_REQUEST, PATHS.matcher(HttpMethod.POST, CALLS)),
            new Route(Operation.CALL_READ, new OrRequestMatcher(read(CALLS), read(CALLS + "/*"))),
            new Route(Operation.CALL_ACTION, new OrRequestMatcher(PATHS.matcher(HttpMethod.POST, CALLS + "/*/claim"),
                    PATHS.matcher(HttpMethod.POST, CALLS + "/*/resolve"))),
            new Route(Operation.COMMAND_STATUS, new OrRequestMatcher(read(TABLES + "/*/commands/*"),
                    read(ORDERS + "/*/served-commands/*"))),
            new Route(Operation.LIST_READ, new OrRequestMatcher(read(TABLES), read(ORDERS), read(TABLES + "/*/orders"))),
            new Route(Operation.DETAIL_READ, new OrRequestMatcher(read(TABLES + "/*"), read(ORDERS + "/*"))));

    /** An order detail reads Order twice (the order and its cancellations); every other list or detail read once. */
    private static final RequestMatcher ORDER_DETAIL = read(ORDERS + "/*");

    private final RateLimiter limits;
    private final HandlerExceptionResolver errors;

    public RequestRateLimitFilter(RateLimiter limits, HandlerExceptionResolver errors) {
        this.limits = limits;
        this.errors = errors;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        Operation operation = ROUTES.stream().filter(route -> route.matcher().matches(request))
                .map(Route::operation).findFirst().orElse(null);
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        Object principal = authentication == null ? null : authentication.getPrincipal();
        try {
            if (operation == Operation.GUEST_CALL_REQUEST && principal instanceof AuthenticatedGuest guest) {
                limits.perGuest(operation, guest);
            } else if (operation != null && operation != Operation.GUEST_CALL_REQUEST
                    && principal instanceof AuthenticatedStaff staff) {
                limits.perWaiter(operation, staff);
                if (operation == Operation.LIST_READ || operation == Operation.DETAIL_READ) {
                    limits.downstreamRead(staff, ORDER_DETAIL.matches(request) ? 2 : 1);
                }
            }
        } catch (RateLimitedException | RateLimitUnavailableException refused) {
            // The controller advice writes the same problem format as every other error of this API.
            errors.resolveException(request, response, null, refused);
            return;
        }
        chain.doFilter(request, response);
    }

    private static RequestMatcher read(String path) {
        return new OrRequestMatcher(PATHS.matcher(HttpMethod.GET, path), PATHS.matcher(HttpMethod.HEAD, path));
    }

    private record Route(Operation operation, RequestMatcher matcher) {
    }
}
