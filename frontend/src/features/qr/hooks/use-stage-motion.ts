import { useLayoutEffect, useRef, type RefObject } from "react";
import { flightEasing, flightFrom, placeOf, placeOfBadge, type Place } from "../model/table-flight";

interface Scene {
  /** The table that takes the stage or leaves it; a new one has no id yet. */
  id: string | null;
  place: Place | null;
  scrollY: number;
  ghost: Ghost | null;
}

interface Ghost {
  element: HTMLElement;
  left: number;
  top: number;
  origin: string;
}

/** A ghost whose animation never ended goes away by then. */
const ghostTime = 700;

const drawingIn = (parent: Element | null | undefined) =>
  parent?.querySelector<SVGSVGElement>("svg.table-drawing") ?? null;

function itemIn(root: Element, id: string | null): HTMLElement | null {
  const items = root.querySelectorAll<HTMLElement>("[data-browse] [data-table]");
  return [...items].find(({ dataset }) => dataset.table === id) ?? null;
}

function placeIn(item: Element | null): Place | null {
  const drawing = drawingIn(item);
  if (drawing) return placeOf(drawing);
  const badge = item?.querySelector("[data-badge]");
  return badge ? placeOfBadge(badge) : null;
}

/** A picture of the list that fades away while the stage is already there. */
function ghostOf(browse: HTMLElement, item: HTMLElement | null, place: Place | null): Ghost {
  const { left, top } = browse.getBoundingClientRect();
  const element = browse.cloneNode(true) as HTMLElement;
  if (item) {
    const own = [...browse.querySelectorAll("[data-table]")].indexOf(item);
    const drawing = drawingIn(element.querySelectorAll("[data-table]")[own]);
    if (drawing) drawing.style.visibility = "hidden";
  }
  for (const named of element.querySelectorAll("[id]")) named.removeAttribute("id");
  for (const moving of element.querySelectorAll(".enter")) moving.classList.remove("enter");
  delete element.dataset.browse;
  element.dataset.ghost = "";
  element.setAttribute("inert", "");
  Object.assign(element.style, { position: "absolute", width: `${browse.offsetWidth}px` });
  return { element, left, top, origin: place ? `${place.x - left}px ${place.y - top}px` : "50% 20%" };
}

/** Does nothing in a browser that cannot animate. */
function play(element: Element | null | undefined, from: Keyframe, options: KeyframeAnimationOptions) {
  return element?.animate?.([from, {}], { fill: "backwards", easing: flightEasing, ...options });
}

/** Lets a drawing fly in front of everything else. */
function fly(drawing: SVGSVGElement, lifted: HTMLElement | SVGSVGElement, place: Place, duration: number) {
  const flight = play(drawing, { transform: flightFrom(place, drawing) }, { duration });
  if (!flight) return;
  const land = () => Object.assign(lifted.style, { position: "", zIndex: "" });
  Object.assign(lifted.style, { position: "relative", zIndex: "6" });
  flight.onfinish = land;
  flight.oncancel = land;
}

function enter(root: HTMLElement, layer: HTMLElement, { place, ghost }: Scene, moves: boolean) {
  window.scrollTo({ top: 0, behavior: "instant" });
  const stage = root.querySelector("[data-stage]");
  stage?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  const drawing = drawingIn(stage);
  if (!moves || !drawing) return;

  if (ghost) {
    const { left, top } = root.getBoundingClientRect();
    const { element, origin } = ghost;
    Object.assign(element.style, {
      left: `${ghost.left - left}px`,
      top: `${ghost.top - top}px`,
      transformOrigin: origin,
    });
    layer.replaceChildren(element);
    element.animate?.(
      [
        { opacity: 1, transform: "none" },
        { opacity: 0, transform: `scale(${place ? 1.5 : 1.04})` },
      ],
      { duration: place ? 420 : 260, easing: flightEasing, fill: "forwards" },
    );
    setTimeout(() => element.remove(), ghostTime);
  }

  if (place) fly(drawing, drawing, place, 640);
  else play(drawing, { transform: "translateY(-90px) scale(0.96)", opacity: 0 }, { duration: 560 });
  play(stage?.querySelector("[data-form]"), { transform: "translateX(18px)", opacity: 0 }, { duration: 420, delay: 140 });
  play(stage?.querySelector("[data-step]"), { opacity: 0 }, { duration: 300, delay: 260 });
}

/** Shows a table and puts the focus on it, or on the button for a new one when it is not there. */
function focusItem(root: HTMLElement, id: string | null): HTMLElement | null {
  const item = itemIn(root, id);
  item?.scrollIntoView?.({ block: "nearest" });
  const next = item?.querySelector<HTMLElement>("[data-edit]") ?? item?.querySelector<HTMLElement>("[aria-expanded]");
  (next ?? root.querySelector<HTMLElement>("[data-new-table]"))?.focus({ preventScroll: true });
  return item;
}

function comeBackTo(root: HTMLElement, layer: HTMLElement, { id, place, scrollY }: Scene, moves: boolean) {
  layer.replaceChildren();
  window.scrollTo({ top: scrollY, behavior: "instant" });
  const item = focusItem(root, id);
  if (!moves) return;

  play(root.querySelector("[data-list]"), { opacity: 0.2 }, { duration: 300, easing: "ease-out" });
  const drawing = drawingIn(item);
  if (item && drawing && place) fly(drawing, item, place, 560);
}

/**
 * The way between the list and the stage. The places are measured right before the change and the flight starts right
 * after it, so `leave` and `comeBack` are called together with the change of `staged`. The parts of the screen are
 * found by their `data-` attributes.
 */
export function useStageMotion(
  host: RefObject<HTMLElement | null>,
  layer: RefObject<HTMLElement | null>,
  { staged, moves }: Readonly<{ staged: boolean; moves: boolean }>,
) {
  const pending = useRef<Scene | null>(null);
  const left = useRef(0);
  const followed = useRef<string | null>(null);

  useLayoutEffect(() => {
    const scene = pending.current;
    pending.current = null;
    if (!scene || !host.current || !layer.current) return;
    if (staged) enter(host.current, layer.current, scene, moves);
    else comeBackTo(host.current, layer.current, scene, moves);
  }, [host, layer, staged, moves]);

  // Runs after a closed window gave the focus back to the button it was opened with.
  useLayoutEffect(() => {
    const id = followed.current;
    followed.current = null;
    if (id !== null && host.current) focusItem(host.current, id);
  });

  const leave = (id: string | null) => {
    left.current = window.scrollY;
    const root = host.current;
    const browse = root?.querySelector<HTMLElement>("[data-browse]");
    const item = root ? itemIn(root, id) : null;
    const place = moves ? placeIn(item) : null;
    const ghost = moves && browse ? ghostOf(browse, item, place) : null;
    pending.current = { id, place, ghost, scrollY: left.current };
  };
  const comeBack = (id: string | null) => {
    const drawing = drawingIn(host.current?.querySelector("[data-stage]"));
    pending.current = { id, place: moves && drawing ? placeOf(drawing) : null, ghost: null, scrollY: left.current };
  };
  /** Without the stage: the table is focused once the list shows it, wherever it went. */
  const follow = (id: string) => {
    followed.current = id;
  };
  return { leave, comeBack, follow };
}
