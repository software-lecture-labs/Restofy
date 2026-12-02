import { render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LightOnly } from "./light-only";

afterEach(() => {
  delete document.documentElement.dataset.theme;
  delete (window as { __restofyOriginalTheme?: string }).__restofyOriginalTheme;
});

describe("LightOnly", () => {
  it.each([["dark"], [undefined]])("forces light while shown and restores %s afterwards", (original) => {
    if (original) document.documentElement.dataset.theme = original;
    const { unmount } = render(<LightOnly />);
    expect(document.documentElement.dataset.theme).toBe("light");
    unmount();
    expect(document.documentElement.dataset.theme).toBe(original);
    expect((window as { __restofyOriginalTheme?: string }).__restofyOriginalTheme).toBeUndefined();
  });

  it("remembers the visitor's own theme even if the layout script already set light", () => {
    document.documentElement.dataset.theme = "light";
    (window as { __restofyOriginalTheme?: string }).__restofyOriginalTheme = "dark";
    const { unmount } = render(<LightOnly />);
    unmount();
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("keeps the page light while switching between customer layouts", () => {
    document.documentElement.dataset.theme = "dark";
    const menu = render(<LightOnly />);
    const table = render(<LightOnly />);

    menu.unmount();
    expect(document.documentElement.dataset.theme).toBe("light");
    table.unmount();
    expect(document.documentElement.dataset.theme).toBe("dark");
  });
});
