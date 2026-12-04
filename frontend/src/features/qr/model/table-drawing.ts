import type { TableStatus } from "./table";

/*
 * Draws a table with its chairs as real boxes seen from a raised corner. Measures are metres: x to the right, y towards
 * the viewer, z up. Nothing here knows about React; the components turn the result into SVG.
 */

type Point = readonly [x: number, y: number];
type Side = "F" | "B" | "L" | "R";

export interface Seat {
  side: Side;
  x: number;
  y: number;
  /** How far the chair is off the floor. */
  lift?: number;
  opacity?: number;
}

/** One visible surface. The class decides its material and how much light it gets. */
export interface Face {
  key: string;
  className: string;
  d: string;
}

export interface DrawnSeat {
  index: number;
  faces: Face[];
  opacity?: number;
  /** Where the chair starts when it is pulled up to the table, in picture units. */
  from: { x: number; y: number };
}

export interface Label {
  size: number;
  lines: { text: string; y: number }[];
}

export interface TableDrawing {
  shadow: string;
  behind: DrawnSeat[];
  faces: Face[];
  grain: string[];
  /** Placement of every plate. */
  plates: string[];
  label: (Label & { transform: string }) | null;
  inFront: DrawnSeat[];
  bounds: Bounds;
}

interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const turn = 0.3;
const tilt = 0.72;
const sinTurn = Math.sin(turn);
const cosTurn = Math.cos(turn);
const sinTilt = Math.sin(tilt);
const cosTilt = Math.cos(tilt);

const tableDepth = 0.82;
const tableTop = 0.75;
const seatGap = 0.64;
const seatOverlap = 0.15;
/** More chairs than this are not drawn; the capacity itself has no such limit. */
export const maxDrawnSeats = 12;
/** The order in which the sides of a table fill up. */
const seatOrder = [..."FBFBLRFBFBFB"] as Side[];
export const outwards: Record<Side, Point> = { F: [0, 1], B: [0, -1], R: [1, 0], L: [-1, 0] };
const rotations: Record<Side, number> = { F: 0, B: Math.PI, R: -Math.PI / 2, L: Math.PI / 2 };

const project = (x: number, y: number, z: number): Point => [
  x * cosTurn - y * sinTurn,
  (x * sinTurn + y * cosTurn) * sinTilt - z * cosTilt,
];
const depthOf = ([x, y]: Point) => x * sinTurn + y * cosTurn;
const farthestFirst = (points: Point[], place: (point: Point) => Point = (point) => point) => {
  points.sort((a, b) => depthOf(place(a)) - depthOf(place(b)));
  return points;
};

const rectangle = (x: number, y: number, width: number, depth: number): Point[] => [
  [x - width / 2, y - depth / 2],
  [x + width / 2, y - depth / 2],
  [x + width / 2, y + depth / 2],
  [x - width / 2, y + depth / 2],
];

function roundedRectangle(width: number, depth: number, radius: number): Point[] {
  const corners = [
    [1, -1, -90],
    [1, 1, 0],
    [-1, 1, 90],
    [-1, -1, 180],
  ];
  return corners.flatMap(([x, y, start]) =>
    Array.from({ length: 5 }, (_, step): Point => {
      const angle = ((start + step * 22.5) * Math.PI) / 180;
      return [
        x * (width / 2 - radius) + Math.cos(angle) * radius,
        y * (depth / 2 - radius) + Math.sin(angle) * radius,
      ];
    }),
  );
}

/** Places the chairs for a capacity and tells how long the table has to be for them. */
export function seatLayout(capacity: number): { length: number; seats: Seat[] } {
  const sides = seatOrder.slice(0, Math.max(0, Math.min(capacity, maxDrawnSeats)));
  const count = (side: Side) => sides.filter((other) => other === side).length;
  const length = Math.max(0.86, Math.max(1, count("F")) * seatGap + 0.14);
  const seats = sides.map((side, index): Seat => {
    const [outX, outY] = outwards[side];
    if (outX !== 0) return { side, x: outX * (length / 2 + seatOverlap), y: 0 };
    const place = sides.slice(0, index).filter((other) => other === side).length;
    return { side, x: (place - (count(side) - 1) / 2) * seatGap, y: outY * (tableDepth / 2 + seatOverlap) };
  });
  return { length, seats };
}

/** The table number as it fits on the table top, or nothing when it would be too small to read. */
export function tableLabel(number: string, length: number): Label | null {
  const words = number.trim().split(/\s+/).slice(0, 2);
  const longest = Math.max(1, ...words.map((word) => word.length));
  const size = Math.min(0.36, (length - 0.18) / (longest * 0.58), words.length > 1 ? 0.24 : 1);
  if (size < 0.17 || (words.length > 1 && length < 1)) return null;
  return {
    size,
    lines: words.map((text, index) => ({ text, y: (index - (words.length - 1) / 2) * size * 0.95 })),
  };
}

export function drawTable(
  number: string,
  seats: readonly Seat[],
  length: number,
  scale: number,
  { occupied = false }: Readonly<{ occupied?: boolean }> = {},
): TableDrawing {
  const bounds: Bounds = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  const at = ([x, y]: Point) => `${(x * scale).toFixed(1)} ${(y * scale).toFixed(1)}`;
  const seen = (point: Point) => {
    const [x, y] = [point[0] * scale, point[1] * scale];
    bounds.left = Math.min(bounds.left, x);
    bounds.top = Math.min(bounds.top, y);
    bounds.right = Math.max(bounds.right, x);
    bounds.bottom = Math.max(bounds.bottom, y);
    return at(point);
  };
  /** The sides of a box that face the viewer, and its top. */
  const box = (key: string, points: Point[], bottom: number, top: number, material: string): Face[] => {
    const faces: Face[] = [];
    points.forEach((a, index) => {
      const b = points[(index + 1) % points.length];
      const [normalX, normalY] = [b[1] - a[1], a[0] - b[0]];
      const light = (normalX * sinTurn + normalY * cosTurn) / (Math.hypot(normalX, normalY) || 1);
      if (light <= 0.02) return;
      const corners = [
        project(a[0], a[1], bottom),
        project(b[0], b[1], bottom),
        project(b[0], b[1], top),
        project(a[0], a[1], top),
      ];
      faces.push({ key: `${key}:side:${index}`, className: `${material}${light > 0.6 ? 1 : 2}`, d: `M${corners.map(seen).join("L")}z` });
    });
    faces.push({ key: `${key}:top`, className: `${material}0`, d: `M${points.map(([x, y]) => seen(project(x, y, top))).join("L")}z` });
    return faces;
  };
  const chair = ({ side, x, y, lift = 0 }: Seat): Face[] => {
    const [cos, sin] = [Math.cos(rotations[side]), Math.sin(rotations[side])];
    const place = ([px, py]: Point): Point => [x + px * cos - py * sin, y + px * sin + py * cos];
    const part = (px: number, py: number, w: number, d: number, bottom: number, top: number, material: string) =>
      box(`${px}:${py}:${bottom}`, rectangle(px, py, w, d).map(place), bottom + lift, top + lift, material);
    const legs = farthestFirst([[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]], place).flatMap(
      ([px, py]) => part(px, py, 0.05, 0.05, 0, 0.43, "f"),
    );
    const cushion = [...part(0, 0, 0.43, 0.43, 0.43, 0.47, "f"), ...part(0, -0.01, 0.36, 0.35, 0.47, 0.51, "c")];
    const back = [
      ...farthestFirst([[-0.18, 0.195], [0.18, 0.195]], place).flatMap(([px, py]) =>
        part(px, py, 0.05, 0.05, 0.47, 0.7, "f"),
      ),
      ...part(0, 0.195, 0.43, 0.055, 0.66, 0.95, "f"),
    ];
    return depthOf(outwards[side]) > 0 ? [...legs, ...cushion, ...back] : [...legs, ...back, ...cushion];
  };
  const drawSeats = (onSide: (side: Side) => boolean): DrawnSeat[] =>
    seats
      .map((seat, index) => ({ seat, index }))
      .filter(({ seat }) => onSide(seat.side))
      .sort((a, b) => depthOf([a.seat.x, a.seat.y]) - depthOf([b.seat.x, b.seat.y]))
      .map(({ seat, index }) => {
        const [outX, outY] = outwards[seat.side];
        const [fromX, fromY] = project(outX * 0.7, outY * 0.7, 0);
        return { index, faces: chair(seat), opacity: seat.opacity, from: { x: fromX * scale, y: fromY * scale } };
      });
  /** Lays something flat on the table top. */
  const flat = (x: number, y: number) => {
    const [left, top] = project(x, y, tableTop);
    const axes = [cosTurn, sinTurn * sinTilt, -sinTurn, cosTurn * sinTilt].map((axis) => (scale * axis).toFixed(2));
    return `matrix(${axes.join(" ")} ${(left * scale).toFixed(1)} ${(top * scale).toFixed(1)})`;
  };
  const grain = (y: number) =>
    `M${at(project(-length / 2 + 0.1, y, tableTop))}L${at(project(length / 2 - 0.1, y, tableTop))}`;
  const plate = ({ side, x }: Seat) => {
    const [outX, outY] = outwards[side];
    return flat(outX ? outX * (length / 2 - 0.17) : x, outY ? outY * (tableDepth / 2 - 0.15) : 0);
  };

  const label = tableLabel(number, length);
  return {
    shadow: `M${roundedRectangle(length + 0.3, tableDepth + 0.3, 0.2)
      .map(([x, y]) => at(project(x, y, 0)))
      .join("L")}z`,
    behind: drawSeats((side) => side === "B" || side === "L"),
    faces: [
      ...farthestFirst(rectangle(0, 0, length - 0.2, tableDepth - 0.2)).flatMap(([x, y]) =>
          box(`leg:${Math.sign(x)}:${Math.sign(y)}`, rectangle(x, y, 0.08, 0.08), 0, 0.66, "w"),
      ),
      ...box("apron", rectangle(0, 0, length - 0.14, tableDepth - 0.14), 0.6, 0.69, "w"),
      ...box("top", roundedRectangle(length, tableDepth, 0.1), 0.69, tableTop, "w"),
    ],
    grain: [grain(-tableDepth / 6), grain(tableDepth / 6)],
    plates: occupied ? seats.filter(({ opacity = 1 }) => opacity > 0.5).map(plate) : [],
    label: label && { ...label, transform: flat(0, 0) },
    inFront: drawSeats((side) => side === "F" || side === "R"),
    bounds,
  };
}

export const planScale = 64;
const planMargin = 3;

/** The picture of a table on its card. Chairs stand away from a table that is being cleaned. */
export function drawPlan({
  number,
  capacity,
  status,
}: Readonly<{ number: string; capacity: number | null; status: TableStatus }>) {
  const { length, seats } = seatLayout(capacity ?? 0);
  const pulled = status === "cleaning" ? 0.2 : 0;
  const placed = seats.map((seat) => ({
    ...seat,
    x: seat.x + outwards[seat.side][0] * pulled,
    y: seat.y + outwards[seat.side][1] * pulled,
  }));
  const drawing = drawTable(number, placed, length, planScale, { occupied: status === "occupied" });
  const { left, top, right, bottom } = drawing.bounds;
  return {
    ...drawing,
    box: {
      x: left - planMargin,
      y: top - planMargin,
      width: right - left + 2 * planMargin,
      height: bottom - top + 2 * planMargin,
    },
  };
}
