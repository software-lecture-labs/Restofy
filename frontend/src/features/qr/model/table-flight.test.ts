import { describe, expect, it } from "vitest";
import { flightFrom, placeOf } from "./table-flight";

function drawing({ left = 0, top = 0, width = 100, height = 100, padding = 0, scale = 100, viewBox = "-50 -50 100 100" }) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", viewBox);
  svg.dataset.scale = String(scale);
  svg.style.paddingLeft = `${padding}px`;
  svg.getBoundingClientRect = () => new DOMRect(left, top, width, height);
  return svg;
}

describe("where a drawn table is", () => {
  it("is the middle of the table and the pixels of a metre", () => {
    expect(placeOf(drawing({ left: 10, top: 20 }))).toMatchObject({ x: 60, y: 70, unit: 100 });
    expect(placeOf(drawing({ width: 200, height: 80, scale: 64 }))).toMatchObject({ x: 100, y: 40, unit: 64 * 0.8 });
  });

  it("counts neither the space around the drawing nor what stands out on one side", () => {
    expect(placeOf(drawing({ padding: 10 })).unit).toBeCloseTo(80);
    expect(placeOf(drawing({ viewBox: "-20 -50 100 100" }))).toMatchObject({ x: 20, y: 50 });
  });
});

describe("a flight", () => {
  it("starts where the table was, as large as it was", () => {
    const from = placeOf(drawing({ left: 300, top: 100 }));
    expect(flightFrom(from, drawing({ width: 200, height: 200 }))).toBe("translate(250.0px,50.0px) scale(0.5000)");
  });

  it("is no movement for the same place", () => {
    const svg = drawing({ left: 5, top: 7, viewBox: "-20 -30 100 100" });
    expect(flightFrom(placeOf(svg), svg)).toBe("translate(0.0px,0.0px) scale(1.0000)");
  });
});
