import { describe, expect, it } from "vitest";
import { aCall, anOrder } from "../testing/fixtures";
import { arrivalsIn, MAX_ARRIVALS, nothingSeen, withArrivals, type Arrival } from "./arrivals";

describe("arrivalsIn", () => {
  it("announces nothing of the first reading: it was there before the panel opened", () => {
    const { arrivals, seen } = arrivalsIn(nothingSeen, [aCall()], [anOrder()], 1);
    expect(arrivals).toEqual([]);
    expect(seen.calls?.size).toBe(1);
    expect(seen.ready?.size).toBe(1);
  });

  it("announces a new unclaimed call and a newly ready order once", () => {
    const first = arrivalsIn(nothingSeen, [aCall()], [anOrder()], 1);
    const second = arrivalsIn(
      first.seen,
      [aCall(), aCall({ id: "c2", type: "BILL", tableId: "t2" }), aCall({ id: "c3", status: "CLAIMED" })],
      [anOrder(), anOrder({ id: "o2", orderNumber: "A-2" })],
      5,
    );

    expect(second.arrivals).toEqual([
      { key: "call:c2", kind: "call", tableId: "t2", callType: "BILL", at: 5 },
      { key: "ready:o2", kind: "ready", tableId: anOrder().table.id, orderNumber: "A-2", at: 5 },
    ]);
    expect(arrivalsIn(second.seen, [aCall({ id: "c2" })], [anOrder({ id: "o2" })], 9).arrivals).toEqual([]);
  });

  it("does not announce a call again when it drops out of one reading and comes back", () => {
    const first = arrivalsIn(nothingSeen, [aCall()], [], 1);
    const gone = arrivalsIn(first.seen, [], [], 2);
    expect(arrivalsIn(gone.seen, [aCall()], [], 3).arrivals).toEqual([]);
  });

  it("starts counting a kind only once that kind has been read", () => {
    // The calls could not be read the first time: the first calls that do arrive were there already.
    const first = arrivalsIn(nothingSeen, undefined, [anOrder()], 1);
    expect(first.seen.calls).toBeNull();
    const second = arrivalsIn(first.seen, [aCall()], undefined, 2);
    expect(second.arrivals).toEqual([]);
    expect(second.seen.ready?.size).toBe(1);
  });
});

describe("withArrivals", () => {
  const arrival = (n: number): Arrival => ({ key: `call:${n}`, kind: "call", tableId: "t", callType: "WAITER", at: n });

  it("keeps the newest few", () => {
    const shown = Array.from({ length: MAX_ARRIVALS }, (_, index) => arrival(index));
    expect(withArrivals(shown, [arrival(99)]).map(({ at }) => at)).toEqual([1, 2, 3, 4, 99]);
  });

  it("keeps the same list when nothing is new", () => {
    const shown = [arrival(1)];
    expect(withArrivals(shown, [])).toBe(shown);
  });
});
