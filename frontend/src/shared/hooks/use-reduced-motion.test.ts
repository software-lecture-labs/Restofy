import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useReducedMotion } from "./use-reduced-motion";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useReducedMotion", () => {
  it("keeps still where the browser cannot tell", () => {
    expect(renderHook(() => useReducedMotion()).result.current).toBe(true);
  });

  it("follows the setting of the system", () => {
    const media = Object.assign(new EventTarget(), { matches: false });
    vi.stubGlobal("matchMedia", () => media);
    const { result } = renderHook(() => useReducedMotion());
    expect(result.current).toBe(false);

    media.matches = true;
    act(() => {
      media.dispatchEvent(new Event("change"));
    });
    expect(result.current).toBe(true);
  });
});
