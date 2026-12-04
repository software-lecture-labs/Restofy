import { describe, expect, it } from "vitest";
import { aCall, aFreeTable, anOrder, aTable, ids } from "../testing/fixtures";
import {
  callTypesByTable,
  countByFilter,
  matchesFilter,
  minutesSince,
  readyByTable,
  tableStateOf,
  type TableExtras,
} from "./board";

const none: TableExtras = { ready: undefined, callTypes: [] };
const ready: TableExtras = { ready: { count: 1, oldestReadyAt: null }, callTypes: [] };

describe("readyByTable", () => {
  it("counts the ready orders of each table and keeps the one that has waited longest", () => {
    const result = readyByTable([
      anOrder({ id: "1", preparation: { status: "READY", startedAt: null, readyAt: "2026-12-02T09:10:00Z", asOf: null } }),
      anOrder({ id: "2", preparation: { status: "READY", startedAt: null, readyAt: "2026-12-02T09:05:00Z", asOf: null } }),
      anOrder({ id: "3", preparation: null }),
    ]);
    expect(result.get(ids.table)).toEqual({ count: 3, oldestReadyAt: "2026-12-02T09:05:00Z" });
  });

  it("leaves out orders of an earlier session", () => {
    expect(readyByTable([anOrder({ session: { id: "old", current: false } })]).size).toBe(0);
  });
});

describe("callTypesByTable", () => {
  it("collects the types of the unresolved calls of the live session only", () => {
    const table = aTable();
    const result = callTypesByTable(
      [
        aCall({ type: "BILL" }),
        aCall({ type: "BILL", id: "dup" }),
        aCall({ type: "HELP", status: "CLAIMED" }),
        aCall({ type: "WAITER", status: "RESOLVED" }),
        aCall({ type: "WAITER", tableSessionId: "earlier" }),
      ],
      [table],
    );
    expect(result.get(table.id)).toEqual(["BILL", "HELP"]);
  });
});

describe("tableStateOf", () => {
  it.each([
    ["disabled", aTable({ active: false, billRequested: true }), none],
    ["disabled", aTable({ operationalStatus: "DISABLED" }), none],
    [
      "pending",
      aTable({ billRequested: true, pendingCommand: { commandId: "c", type: "CLOSE", status: "UNKNOWN", requestedAt: "" } }),
      none,
    ],
    ["bill", aTable({ billRequested: true, openCallCount: 1 }), ready],
    ["call", aTable({ openCallCount: 2 }), ready],
    ["ready", aTable(), ready],
    ["cleaning", aTable({ operationalStatus: "CLEANING", session: null }), none],
    ["closing", aTable({ session: { ...aTable().session!, status: "CLOSING" } }), none],
    ["occupied", aTable(), none],
    ["free", aFreeTable(), none],
  ] as const)("is %s by priority", (state, table, extras) => {
    expect(tableStateOf(table, extras)).toBe(state);
  });

  it("works without extras", () => {
    expect(tableStateOf(aFreeTable())).toBe("free");
  });
});

describe("filters", () => {
  const tables = [
    aTable({ id: "busy" }),
    aTable({ id: "calling", openCallCount: 1 }),
    aTable({ id: "paying", billRequested: true }),
    aTable({ id: "cleaning", operationalStatus: "CLEANING", session: null }),
    aFreeTable({ id: "free" }),
  ];
  const extrasOf = ({ id }: { id: string }) => (id === "busy" ? ready : none);

  it("count every table once per filter it matches", () => {
    expect(countByFilter(tables, extrasOf)).toEqual({
      all: 5,
      occupied: 3,
      calls: 2,
      ready: 1,
      cleaning: 1,
      free: 1,
    });
  });

  it("match one table at a time", () => {
    expect(matchesFilter(tables[1], none, "calls")).toBe(true);
    expect(matchesFilter(tables[0], none, "ready")).toBe(false);
    expect(matchesFilter(tables[4], undefined, "free")).toBe(true);
  });
});

describe("minutesSince", () => {
  const now = Date.parse("2026-12-02T10:00:00Z");
  it.each([
    ["2026-12-02T09:57:30Z", 2],
    ["2026-12-02T10:01:00Z", 0],
    [null, null],
    [undefined, null],
    ["not a date", null],
  ])("from %s is %s", (instant, minutes) => {
    expect(minutesSince(instant, now)).toBe(minutes);
  });
});
