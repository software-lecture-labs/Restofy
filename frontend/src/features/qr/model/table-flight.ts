/*
 * A table flies from one place on the screen to another. Both show it as a drawing, so the one that takes off is never
 * moved: the one that lands starts where the other was, as large as it was.
 */

/** Where a table stands on the screen and how many pixels a unit of it takes. */
export interface Place {
  x: number;
  y: number;
  unit: number;
}

/** The badge of a list stands for its whole table. */
const badgeUnit = 34;
export const flightEasing = "cubic-bezier(0.16, 1, 0.3, 1)";

function middleOf(element: Element): { x: number; y: number } {
  const { left, top, width, height } = element.getBoundingClientRect();
  return { x: left + width / 2, y: top + height / 2 };
}

/** Where the middle of a drawn table is. */
export function placeOf(drawing: SVGSVGElement): Place {
  const [x = 0, y = 0, width = 1, height = 1] = (drawing.getAttribute("viewBox") ?? "").split(" ").map(Number);
  const shown = drawing.getBoundingClientRect();
  const middle = middleOf(drawing);
  const around = 2 * (Number.parseFloat(getComputedStyle(drawing).paddingLeft) || 0);
  const ratio = Math.min((shown.width - around) / width, (shown.height - around) / height);
  return {
    x: middle.x - (x + width / 2) * ratio,
    y: middle.y - (y + height / 2) * ratio,
    unit: ratio * Number(drawing.dataset.scale),
  };
}

export function placeOfBadge(badge: Element): Place {
  return { ...middleOf(badge), unit: badgeUnit };
}

/** Puts a drawing where the table was before. */
export function flightFrom(from: Place, drawing: SVGSVGElement): string {
  const to = placeOf(drawing);
  if (!to.unit) return "none";
  const origin = middleOf(drawing);
  const size = from.unit / to.unit;
  const x = from.x - (origin.x + (to.x - origin.x) * size);
  const y = from.y - (origin.y + (to.y - origin.y) * size);
  return `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(${size.toFixed(4)})`;
}
