import { describe, expect, it } from "vitest";
import { drawTable, seatLayout } from "./table-drawing";
import { advance, atRest, isMoving, stageBox, withSeats, type Stage } from "./table-stage";

const frame = 1 / 60;
const run = (stage: Stage, seconds: number) => {
  let now = stage;
  for (let time = 0; time < seconds; time += frame) now = advance(now, frame);
  return now;
};
const places = ({ seats }: Stage) => seats.map(({ side, x, y }) => ({ side, x, y }));

describe("the chairs on the stage", () => {
  it("stand at their places from the beginning", () => {
    const stage = atRest(4);
    const { length, seats } = seatLayout(4);
    expect(places(stage)).toEqual(seats);
    expect(stage).toHaveLength(length);
    expect(isMoving(stage)).toBe(false);
  });

  it("come from outside and above, invisible at first", () => {
    const stage = withSeats(atRest(1), 2);
    const [, target] = seatLayout(2).seats;
    const [, added] = stage.seats;
    expect(added.y).toBeCloseTo(target.y - 0.9);
    expect(added).toMatchObject({ lift: 0.28, opacity: 0 });
    expect(isMoving(stage)).toBe(true);
  });

  it("arrive one after the other when several are added", () => {
    const stage = run(withSeats(atRest(0), 3), 0.1);
    expect(stage.seats[0].opacity).toBeGreaterThan(stage.seats[1].opacity);
    expect(stage.seats[2].opacity).toBe(0);
  });

  it("end exactly at their places", () => {
    const stage = run(withSeats(atRest(2), 7), 2);
    expect(stage).toEqual(atRest(7));
    expect(isMoving(stage)).toBe(false);
  });

  it("leave outwards and are gone afterwards", () => {
    const leaving = withSeats(atRest(2), 1);
    expect(leaving.seats).toHaveLength(2);
    const later = run(leaving, 0.1);
    expect(later.seats[1].y).toBeLessThan(leaving.seats[1].y);
    expect(later.seats[1].opacity).toBeLessThan(1);
    expect(run(leaving, 2)).toEqual(atRest(1));
  });

  it("come back after having been taken away", () => {
    const stage = run(withSeats(withSeats(atRest(2), 0), 2), 2);
    expect(stage).toEqual(atRest(2));
  });

  it("are at their places at once without motion", () => {
    expect(withSeats(withSeats(atRest(6), 2), 9, false)).toEqual(atRest(9));
  });

  it("never move further than a long frame", () => {
    const stage = withSeats(atRest(1), 2);
    expect(advance(stage, 5)).toEqual(advance(stage, 0.04));
  });

  it("shows the whole table however long it is", () => {
    for (const capacity of [0, 2, 12]) {
      const { length, seats } = atRest(capacity);
      const box = stageBox(length);
      const { bounds } = drawTable("1", seats, length, 100);
      expect(box.x).toBeLessThan(bounds.left);
      expect(box.y).toBeLessThan(bounds.top);
      expect(box.x + box.width).toBeGreaterThan(bounds.right);
      expect(box.y + box.height).toBeGreaterThan(bounds.bottom);
    }
  });
});

describe("a drawn chair that moves", () => {
  it("is drawn higher while it is lifted", () => {
    const [seat] = seatLayout(1).seats;
    const top = (lift?: number) => drawTable("1", [{ ...seat, lift }], 0.86, 100).inFront[0].faces[0].d;
    expect(top(0)).toBe(top());
    expect(top(0.2)).not.toBe(top());
  });

  it("carries its opacity and sets no plate before it is there", () => {
    const [seat] = seatLayout(1).seats;
    const draw = (opacity?: number) => drawTable("1", [{ ...seat, opacity }], 0.86, 100, { occupied: true });
    expect(draw(0.3).inFront[0].opacity).toBe(0.3);
    expect(draw(0.3).plates).toHaveLength(0);
    expect(draw().plates).toHaveLength(1);
  });
});
