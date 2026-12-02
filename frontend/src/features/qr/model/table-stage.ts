import { outwards, seatLayout, type Seat } from "./table-drawing";

/*
 * The table on the stage: chairs that come, go and make room for each other. Every frame is calculated from the one
 * before, so a change can arrive while the last one is still under way.
 */

export interface StageSeat extends Required<Seat> {
  targetX: number;
  targetY: number;
  /** Seconds until the chair sets off. */
  wait: number;
  leaving: boolean;
}

export interface Stage {
  length: number;
  targetLength: number;
  seats: readonly StageSeat[];
}

export const stageScale = 100;
const longestFrame = 0.04;
const away = 0.9;
const lifted = 0.28;
const liftedOnLeaving = 0.12;

/** The table with its chairs in place. */
export function atRest(count: number): Stage {
  const { length, seats } = seatLayout(count);
  return {
    length,
    targetLength: length,
    seats: seats.map((seat) => ({
      ...seat,
      targetX: seat.x,
      targetY: seat.y,
      lift: 0,
      opacity: 1,
      wait: 0,
      leaving: false,
    })),
  };
}

/** Asks for a number of chairs. With motion they come and go over the following frames. */
export function withSeats(stage: Stage, count: number, moves = true): Stage {
  if (!moves) return atRest(count);
  const { length, seats: places } = seatLayout(count);
  const staying = stage.seats.filter(({ leaving }) => !leaving);
  const seats = staying.map((seat, index): StageSeat => {
    const place = places[index];
    return place ? { ...seat, targetX: place.x, targetY: place.y } : { ...seat, leaving: true, wait: 0 };
  });
  const added = places.slice(staying.length).map((place, index): StageSeat => {
    const [outX, outY] = outwards[place.side];
    return {
      side: place.side,
      x: place.x + outX * away,
      y: place.y + outY * away,
      targetX: place.x,
      targetY: place.y,
      lift: lifted,
      opacity: 0,
      wait: index * 0.06,
      leaving: false,
    };
  });
  const onTheirWayOut = stage.seats.filter(({ leaving }) => leaving);
  return { length: stage.length, targetLength: length, seats: [...seats, ...onTheirWayOut, ...added] };
}

function moved(seat: StageSeat, seconds: number, pace: number): StageSeat {
  if (seat.wait > 0) return { ...seat, wait: seat.wait - seconds };
  const [outX, outY] = outwards[seat.side];
  const goalX = seat.targetX + (seat.leaving ? outX * away : 0);
  const goalY = seat.targetY + (seat.leaving ? outY * away : 0);
  const fade = 1 - Math.exp(-seconds * (seat.leaving ? 11 : 14));
  return {
    ...seat,
    x: seat.x + (goalX - seat.x) * pace,
    y: seat.y + (goalY - seat.y) * pace,
    lift: seat.lift + ((seat.leaving ? liftedOnLeaving : 0) - seat.lift) * pace,
    opacity: seat.opacity + ((seat.leaving ? 0 : 1) - seat.opacity) * fade,
  };
}

const isSeatMoving = ({ x, y, targetX, targetY, lift, opacity, wait, leaving }: StageSeat) =>
  leaving || wait > 0 || Math.abs(x - targetX) + Math.abs(y - targetY) + lift + 1 - opacity > 0.004;

export function isMoving({ length, targetLength, seats }: Stage): boolean {
  return Math.abs(length - targetLength) > 0.002 || seats.some(isSeatMoving);
}

/** The next frame. Once nothing moves visibly any more, everything stands exactly at its place. */
export function advance(stage: Stage, elapsed: number): Stage {
  const seconds = Math.min(elapsed, longestFrame);
  const pace = 1 - Math.exp(-seconds * 9);
  const next: Stage = {
    ...stage,
    length: stage.length + (stage.targetLength - stage.length) * pace,
    seats: stage.seats
      .map((seat) => moved(seat, seconds, pace))
      .filter(({ leaving, opacity }) => !leaving || opacity >= 0.03),
  };
  return isMoving(next) ? next : atRest(next.seats.length);
}

/** What the picture shows; it widens with the table. */
export function stageBox(length: number): { x: number; y: number; width: number; height: number } {
  const width = (Math.max(1.5, length) + 1.75) * stageScale;
  const height = (2.1 + length * 0.2) * stageScale;
  return { x: -width / 2, y: -height / 2 - 0.2 * stageScale, width, height };
}
