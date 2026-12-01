package com.restofy.waiter.api;

import com.restofy.waiter.support.DownstreamStub;
import com.restofy.waiter.support.FakeBackends;
import com.restofy.waiter.support.FakeQrCommands.Fault;
import com.restofy.waiter.support.TableCommandApiBase;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The request budgets of the Waiter API end to end: the real filter chain, services and counters on PostgreSQL,
 * QR and Order as local HTTP stubs. The limits are tiny here so few requests reach them; the production defaults
 * live in application.properties. The central promise: a limit is always temporary (429 + Retry-After) and never
 * stands between a waiter and the outcome of a close or serve whose answer was lost.
 */
@TestPropertySource(properties = {
        "restofy.rate-limit.window-seconds=60",
        "restofy.rate-limit.limits.guest-call-request=3",
        "restofy.rate-limit.limits.call-read=2",
        "restofy.rate-limit.limits.call-action=2",
        "restofy.rate-limit.limits.list-read=2",
        "restofy.rate-limit.limits.detail-read=5",
        "restofy.rate-limit.limits.waiter-order-read=10",
        "restofy.rate-limit.limits.restaurant-downstream-read=3",
        "restofy.rate-limit.limits.command-status=2",
        "restofy.rate-limit.limits.new-table-command=3",
        "restofy.rate-limit.limits.new-serve=2",
        "restofy.rate-limit.limits.restaurant-new-serve=10"})
class WaiterRateLimitApiTests extends TableCommandApiBase {

    private static final String QR_TABLE_LIST = "/api/v1/internal/tables";
    private static final String SERVE_POST = "/api/v1/internal/orders/[0-9a-f-]{36}/serve";

    private ResultActions tables(RequestPostProcessor staff) throws Exception {
        return mockMvc.perform(get("/api/v1/waiters/tables").with(staff));
    }

    private ResultActions serve(UUID waiter, FakeBackends.Order order, String key) throws Exception {
        return mockMvc.perform(post("/api/v1/waiters/orders/" + order.id() + "/served").with(asWaiter(waiter))
                .with(staffCsrf()).header("Idempotency-Key", key).contentType(MediaType.APPLICATION_JSON)
                .content("{\"tableSessionId\":\"" + order.sessionId() + "\",\"expectedVersion\":" + order.version() + "}"));
    }

    private FakeBackends.Order readyOrder(String number) {
        return addOrder(table, S1, number, "ACCEPTED", "PENDING", "READY", "2026-10-16T09:00:00Z");
    }

    private static void assertRateLimited(ResultActions result) throws Exception {
        String retryAfter = result.andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("RATE_LIMITED"))
                .andReturn().getResponse().getHeader("Retry-After");
        long seconds = Long.parseLong(retryAfter);
        assertTrue(seconds >= 1 && seconds <= 60, "Retry-After is within the window: " + seconds);
    }

    private int rateLimitRows() {
        return count("SELECT count(*) FROM waiter_rate_limits");
    }

    // ----- reads -----

    @Test
    void aWaitersListReadsBeyondTheBudgetAreRefusedBeforeAnyDownstreamCall() throws Exception {
        tables(asWaiter(WAITER_A)).andExpect(status().isOk());
        tables(asWaiter(WAITER_A)).andExpect(status().isOk());

        assertRateLimited(tables(asWaiter(WAITER_A)));
        assertEquals(2, STUB.requests("GET", QR_TABLE_LIST).size(), "a refused read costs QR nothing");
    }

    @Test
    void theRestaurantsSharedReadBudgetCapsAllItsWaitersButNoOtherRestaurant() throws Exception {
        tables(asWaiter(WAITER_A)).andExpect(status().isOk());
        tables(asWaiter(WAITER_A)).andExpect(status().isOk());
        // Waiter B has an allowance of their own, but the restaurant's shared one (3) is spent after one more read.
        tables(asWaiter(WAITER_B)).andExpect(status().isOk());
        assertRateLimited(tables(asWaiter(WAITER_B)));

        tables(asWaiterOf(OTHER_RESTAURANT)).andExpect(status().isOk());
    }

    @Test
    void anOrderDetailCountsAsTheTwoOrderRequestsItCauses() throws Exception {
        FakeBackends.Order order = readyOrder("A-1");
        mockMvc.perform(get("/api/v1/waiters/orders/" + order.id()).with(asWaiter(WAITER_A))).andExpect(status().isOk());
        tables(asWaiter(WAITER_A)).andExpect(status().isOk());

        // 2 (detail) + 1 (list) spent the restaurant's 3; counted per Waiter request one read would still be left.
        assertRateLimited(tables(asWaiter(WAITER_A)));
    }

    @Test
    void anUnauthenticatedRequestIsRefusedWithoutOpeningABucket() throws Exception {
        mockMvc.perform(get("/api/v1/waiters/tables")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/waiters/calls")).andExpect(status().isUnauthorized());

        assertEquals(0, rateLimitRows());
    }

    @Test
    void aSpentBudgetComesBackWhenTheWindowEnds() throws Exception {
        tables(asWaiter(WAITER_A)).andExpect(status().isOk());
        tables(asWaiter(WAITER_A)).andExpect(status().isOk());
        assertRateLimited(tables(asWaiter(WAITER_A)));

        jdbc.update("UPDATE waiter_rate_limits SET expires_at = now() - interval '1 second'");
        tables(asWaiter(WAITER_A)).andExpect(status().isOk());
    }

    @Test
    void simultaneousReadsOfOneWaiterAreCountedExactly() throws Exception {
        List<Callable<Answer>> reads = new ArrayList<>();
        for (int i = 0; i < 6; i++) reads.add(asTask(() -> tables(asWaiter(WAITER_A))));

        List<Answer> answers = race(reads);

        assertEquals(2, answers.stream().filter(answer -> answer.status() == 200).count(), answers.toString());
        assertEquals(4, answers.stream().filter(answer -> answer.status() == 429).count(), answers.toString());
    }

    @Test
    void callReadsAndCallActionsHaveTheirOwnBudgets() throws Exception {
        UUID unknownCall = UUID.randomUUID();
        staffCommand(asWaiter(WAITER_A), unknownCall, "claim", newKey(), 0).andExpect(status().isNotFound());
        staffCommand(asWaiter(WAITER_A), unknownCall, "resolve", newKey(), 0).andExpect(status().isNotFound());
        assertRateLimited(staffCommand(asWaiter(WAITER_A), unknownCall, "claim", newKey(), 0));

        mockMvc.perform(get("/api/v1/waiters/calls").with(asWaiter(WAITER_A))).andExpect(status().isOk());
        mockMvc.perform(get("/api/v1/waiters/calls/" + unknownCall).with(asWaiter(WAITER_A)))
                .andExpect(status().isNotFound());
        assertRateLimited(mockMvc.perform(get("/api/v1/waiters/calls").with(asWaiter(WAITER_A))));
        tables(asWaiter(WAITER_A)).andExpect(status().isOk());
    }

    @Test
    void aGuestsRepeatedRequestsAreCappedEvenWhenTheyCreateNothing() throws Exception {
        FakeBackends.Guest guest = addGuest(table);
        raiseCall(guest, "WAITER").andExpect(status().isCreated());
        raiseCall(guest, "WAITER").andExpect(status().isOk());
        raiseCall(guest, "WAITER").andExpect(status().isOk());

        // The request budget, not the new-call limit of ADR-WAITER-002 (CALL_RATE_LIMITED): nothing new was asked.
        assertRateLimited(raiseCall(guest, "WAITER"));
        assertEquals(1, count("SELECT count(*) FROM service_requests"));
        raiseCall(addGuest(table), "WAITER").andExpect(status().isCreated());
    }

    // ----- close / cleaned -----

    @Test
    void onlyNewTableCommandsAreCountedARepeatIsNever() throws Exception {
        String key = newKey();
        close(asWaiter(WAITER_A), table.id(), S1, key, versionBody(3)).andExpect(status().isOk());
        for (int i = 0; i < 5; i++) {
            close(asWaiter(WAITER_A), table.id(), S1, key, versionBody(3)).andExpect(status().isOk())
                    .andExpect(jsonPath("$.status").value("COMPLETED"));
        }
        assertNotEquals(429, closeSession(3).andReturn().getResponse().getStatus());
        assertNotEquals(429, closeSession(3).andReturn().getResponse().getStatus());

        assertRateLimited(closeSession(3));
        assertEquals(3, closePosts().size(), "the refused new command never reached QR");
    }

    @Test
    void aCloseWhoseAnswerWasLostCanStillBeQueriedAndRepeatedWithNoBudgetLeft() throws Exception {
        UUID bill = call(S1, "BILL", "OPEN");
        qrCommands.failNextClose(Fault.HANG_BEFORE_APPLY);
        String key = newKey();
        close(asWaiter(WAITER_A), table.id(), S1, key, versionBody(3)).andExpect(status().isGatewayTimeout())
                .andExpect(jsonPath("$.code").value("CLOSE_RESULT_UNKNOWN"));
        UUID commandId = commandId();

        // The waiter spends every other budget: new commands and the reads of the restaurant.
        FakeBackends.Table other = addTable("13", "OCCUPIED", S2);
        close(asWaiter(WAITER_A), other.id(), S2, newKey(), versionBody(3)).andExpect(status().isOk());
        close(asWaiter(WAITER_A), other.id(), S2, newKey(), versionBody(3));
        assertRateLimited(close(asWaiter(WAITER_A), other.id(), S2, newKey(), versionBody(3)));
        tables(asWaiter(WAITER_A)).andExpect(status().isOk());
        tables(asWaiter(WAITER_A)).andExpect(status().isOk());
        assertRateLimited(tables(asWaiter(WAITER_A)));

        // The status read has its own budget, and the repeat of the very same request is not a new command.
        commandStatus(table.id(), commandId).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UNKNOWN"));
        close(asWaiter(WAITER_A), table.id(), S1, key, versionBody(3)).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETED"))
                .andExpect(jsonPath("$.commandId").value(commandId.toString()));
        assertEquals("CANCELLED", callStatus(bill));
    }

    @Test
    void commandStatusReadsAreLimitedOnlyByTheirOwnBudget() throws Exception {
        tables(asWaiter(WAITER_A)).andExpect(status().isOk());
        tables(asWaiter(WAITER_A)).andExpect(status().isOk());
        assertRateLimited(tables(asWaiter(WAITER_A)));

        UUID unknown = UUID.randomUUID();
        commandStatus(table.id(), unknown).andExpect(status().isNotFound());
        commandStatus(table.id(), unknown).andExpect(status().isNotFound());
        assertRateLimited(commandStatus(table.id(), unknown));
    }

    @Test
    void aQrRateLimitOnTheFirstAttemptLeavesNoCommandBehindAndTheSameRequestWorksLater() throws Exception {
        qrCommands.failNextClose(Fault.RATE_LIMITED);
        String key = newKey();

        close(asWaiter(WAITER_A), table.id(), S1, key, versionBody(3))
                .andExpect(status().isServiceUnavailable())
                .andExpect(header().string("Retry-After", "17"))
                .andExpect(jsonPath("$.code").value("DEPENDENCY_RATE_LIMITED"))
                .andExpect(jsonPath("$.dependency").value("qr"));
        assertEquals(0, count("SELECT count(*) FROM table_commands"),
                "QR processed nothing: no unknown close is left to block the table or wait for a reconciler");

        close(asWaiter(WAITER_A), table.id(), S1, key, versionBody(3)).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETED"));
        assertEquals(2, closePosts().size());
        assertEquals(1, count("SELECT count(*) FROM table_commands"));
    }

    @Test
    void aQrRateLimitOnARepeatKeepsTheCommandUnknownBecauseAnEarlierAttemptMayHaveLanded() throws Exception {
        qrCommands.failNextClose(Fault.HANG_BEFORE_APPLY);
        String key = newKey();
        close(asWaiter(WAITER_A), table.id(), S1, key, versionBody(3)).andExpect(status().isGatewayTimeout());

        qrCommands.failNextClose(Fault.RATE_LIMITED);
        close(asWaiter(WAITER_A), table.id(), S1, key, versionBody(3))
                .andExpect(status().isServiceUnavailable())
                .andExpect(header().string("Retry-After", "17"))
                .andExpect(jsonPath("$.code").value("CLOSE_RESULT_UNKNOWN"));
        assertEquals("UNKNOWN", commandRow().get("status"));

        close(asWaiter(WAITER_A), table.id(), S1, key, versionBody(3)).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETED"));
    }

    @Test
    void aQrRateLimitOnAReadIsAServiceUnavailableWithItsRetryAfter() throws Exception {
        STUB.override("GET", QR_TABLE_LIST, request -> DownstreamStub.Response.tooManyRequests("9"));

        tables(asWaiter(WAITER_A)).andExpect(status().isServiceUnavailable())
                .andExpect(header().string("Retry-After", "9"))
                .andExpect(jsonPath("$.code").value("DEPENDENCY_RATE_LIMITED"));
    }

    // ----- serve -----

    @Test
    void onlyNewServeCommandsAreCounted() throws Exception {
        FakeBackends.Order first = readyOrder("ORD-1");
        String key = newKey();
        serve(WAITER_A, first, key).andExpect(status().isOk());
        for (int i = 0; i < 4; i++) serve(WAITER_A, first, key).andExpect(status().isOk());
        serve(WAITER_A, readyOrder("ORD-2"), newKey()).andExpect(status().isOk());

        assertRateLimited(serve(WAITER_A, readyOrder("ORD-3"), newKey()));
        assertEquals(2, STUB.requests("POST", SERVE_POST).size());
        serve(WAITER_B, readyOrder("ORD-4"), newKey()).andExpect(status().isOk());
    }

    @Test
    void anOrderRateLimitOnTheFirstAttemptLeavesNoCommandAndTheSameRequestWorksLater() throws Exception {
        FakeBackends.Order order = readyOrder("ORD-1");
        backends.failNextServe(FakeBackends.ServeFault.RATE_LIMITED);
        String key = newKey();

        serve(WAITER_A, order, key).andExpect(status().isServiceUnavailable())
                .andExpect(header().string("Retry-After", "23"))
                .andExpect(jsonPath("$.code").value("DEPENDENCY_RATE_LIMITED"))
                .andExpect(jsonPath("$.dependency").value("order"));
        assertEquals(0, count("SELECT count(*) FROM order_serve_commands"));

        serve(WAITER_A, order, key).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("CONFIRMED"));
        assertEquals(1, count("SELECT count(*) FROM order_serve_commands"));
    }

    @Test
    void aServeWhoseAnswerWasLostCanBeRepeatedWithNoNewServeBudgetLeft() throws Exception {
        FakeBackends.Order lost = readyOrder("ORD-1");
        backends.failNextServe(FakeBackends.ServeFault.HANG_BEFORE_APPLY);
        String key = newKey();
        serve(WAITER_A, lost, key).andExpect(status().isGatewayTimeout())
                .andExpect(jsonPath("$.code").value("SERVE_RESULT_UNKNOWN"));
        serve(WAITER_A, readyOrder("ORD-2"), newKey()).andExpect(status().isOk());
        assertRateLimited(serve(WAITER_A, readyOrder("ORD-3"), newKey()));

        serve(WAITER_A, lost, key).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("CONFIRMED"));
    }
}
