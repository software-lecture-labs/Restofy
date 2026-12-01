"use client";

import { useLayoutEffect } from "react";

type ThemeMemory = Window & { __restofyOriginalTheme?: string };

/**
 * The customer menu is light only. The theme is chosen by the platform's `data-theme` attribute, so this sets it to
 * "light" for as long as a menu page is shown and puts the visitor's own choice back when the menu is left. Nothing is
 * stored: the platform's theme cookie and the shared theme files are not touched. The route layout also sets the
 * attribute before the first paint (when it is not already light), so a phone in dark mode does not flash dark; it
 * leaves the visitor's own value in `window.__restofyOriginalTheme`.
 */
export function LightOnly() {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const memory: ThemeMemory = window;
    memory.__restofyOriginalTheme ??= root.dataset.theme ?? "";
    root.dataset.theme = "light";
    return () => {
      const original = memory.__restofyOriginalTheme;
      delete memory.__restofyOriginalTheme;
      if (original === undefined) return;
      if (original === "") delete root.dataset.theme;
      else root.dataset.theme = original;
    };
  }, []);

  return null;
}
