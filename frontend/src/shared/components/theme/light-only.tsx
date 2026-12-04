"use client";

import { useLayoutEffect } from "react";

type ThemeMemory = Window & { __restofyOriginalTheme?: string };
let activeLayouts = 0;

/**
 * Keep customer layouts light and restore the visitor's theme when the last layout is left.
 * The pre-paint script may already have saved the original value on window.
 */
export function LightOnly() {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const memory: ThemeMemory = window;
    memory.__restofyOriginalTheme ??= root.dataset.theme ?? "";
    root.dataset.theme = "light";
    activeLayouts++;
    return () => {
      if (--activeLayouts > 0) return;
      const original = memory.__restofyOriginalTheme;
      delete memory.__restofyOriginalTheme;
      if (original === undefined) return;
      if (original === "") delete root.dataset.theme;
      else root.dataset.theme = original;
    };
  }, []);

  return null;
}
