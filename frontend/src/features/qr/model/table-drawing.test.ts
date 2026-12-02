import { describe, expect, it } from "vitest";
import { drawPlan, drawTable, seatLayout, tableLabel } from "./table-drawing";

describe("seatLayout", () => {
  it.each([
    [0, 0],
    [1, 1],
    [5, 5],
    [12, 12],
    [40, 12],
  ])("draws a table for %i people with %i chairs", (capacity, chairs) => {
    expect(seatLayout(capacity).seats).toHaveLength(chairs);
  });

  it("makes the table longer for more people", () => {
    expect(seatLayout(12).length).toBeGreaterThan(seatLayout(4).length);
  });

  it("never puts two chairs on the same spot", () => {
    const spots = seatLayout(12).seats.map(({ side, x, y }) => `${side} ${x} ${y}`);
    expect(new Set(spots).size).toBe(12);
  });
});

describe("tableLabel", () => {
  it("writes a short number on the table", () => {
    expect(tableLabel("7", 1.3)?.lines.map(({ text }) => text)).toEqual(["7"]);
  });

  it("splits two words over two lines", () => {
    expect(tableLabel("Teras 1", 1.42)?.lines.map(({ text }) => text)).toEqual(["Teras", "1"]);
  });

  it("leaves out a number that would not be readable", () => {
    expect(tableLabel("ÇokUzunBirNumara", 0.86)).toBeNull();
    expect(tableLabel("Teras 1", 0.86)).toBeNull();
  });
});

describe("drawTable", () => {
  it("draws the chairs behind the table apart from those in front of it", () => {
    const { seats, length } = seatLayout(4);
    const drawing = drawTable("1", seats, length, 64);
    expect(drawing.behind).toHaveLength(2);
    expect(drawing.inFront).toHaveLength(2);
  });

  it("sets a place for everybody only when guests sit there", () => {
    const { seats, length } = seatLayout(4);
    expect(drawTable("1", seats, length, 64).plates).toHaveLength(0);
    expect(drawTable("1", seats, length, 64, { occupied: true }).plates).toHaveLength(4);
  });

  it("lets every chair come from its own side", () => {
    const { seats, length } = seatLayout(2);
    const { behind, inFront } = drawTable("1", seats, length, 64);
    expect(behind[0].from.y).toBeLessThan(0);
    expect(inFront[0].from.y).toBeGreaterThan(0);
  });
});

describe("drawPlan", () => {
  it("fits the picture around everything that is drawn", () => {
    const plan = drawPlan({ number: "1", capacity: 4, status: "free" });
    const points = [...plan.behind, ...plan.inFront]
      .flatMap(({ faces }) => faces)
      .flatMap(({ d }) => [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)]);
    const { x, y, width, height } = plan.box;
    for (const [, pointX, pointY] of points) {
      expect(Number(pointX)).toBeGreaterThanOrEqual(x);
      expect(Number(pointX)).toBeLessThanOrEqual(x + width);
      expect(Number(pointY)).toBeGreaterThanOrEqual(y);
      expect(Number(pointY)).toBeLessThanOrEqual(y + height);
    }
    expect(points.length).toBeGreaterThan(0);
  });

  it("pulls the chairs away from a table that is being cleaned", () => {
    const free = drawPlan({ number: "1", capacity: 4, status: "free" });
    const cleaning = drawPlan({ number: "1", capacity: 4, status: "cleaning" });
    expect(cleaning.box.height).toBeGreaterThan(free.box.height);
  });

  it("draws a table without a known capacity on its own", () => {
    const plan = drawPlan({ number: "1", capacity: null, status: "free" });
    expect([...plan.behind, ...plan.inFront]).toHaveLength(0);
    expect(plan.box.width).toBeGreaterThan(0);
  });
});
