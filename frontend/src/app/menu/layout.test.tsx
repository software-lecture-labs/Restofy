import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("next-intl/server", () => ({ getLocale: vi.fn(), getMessages: vi.fn() }));
import { getLocale } from "next-intl/server";
import MenuLayout, { generateMetadata } from "./layout";

describe("menu metadata", () => {
  it.each([["tr", "Menü · Restofy"], ["en", "Menu · Restofy"]])("localizes the title in %s", async (locale, title) => {
    vi.mocked(getLocale).mockResolvedValue(locale as "tr" | "en");
    expect(await generateMetadata()).toEqual({
      title,
      robots: { index: false, follow: false },
    });
  });
});

describe("light-only menu layout", () => {
  type Memory = Window & { __restofyOriginalTheme?: string };
  const root = document.documentElement;

  // The layout is a server component: the browser gets its script in the HTML and runs it while parsing.
  const html = () => renderToStaticMarkup(<MenuLayout params={Promise.resolve({})}><p>child</p></MenuLayout>);

  function runScript(prefersDark: boolean) {
    const code = /<script>([\s\S]*?)<\/script>/.exec(html())?.[1] ?? "";
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: prefersDark && query.includes("dark") }));
    new Function(code)();
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    delete root.dataset.theme;
    delete (window as Memory).__restofyOriginalTheme;
  });

  it("puts the pre-paint script before its children", () => {
    const markup = html();
    expect(markup.indexOf("<script>")).toBe(0);
    expect(markup).toContain("<p>child</p>");
  });

  it("switches a dark page to light before paint and remembers the visitor's choice", () => {
    root.dataset.theme = "dark";
    runScript(false);
    expect(root.dataset.theme).toBe("light");
    expect((window as Memory).__restofyOriginalTheme).toBe("dark");
  });

  it("switches a page that follows a dark operating system to light", () => {
    runScript(true);
    expect(root.dataset.theme).toBe("light");
    expect((window as Memory).__restofyOriginalTheme).toBe("");
  });

  it("leaves an already light page untouched, so its server HTML still matches", () => {
    runScript(false);
    expect(root.dataset.theme).toBeUndefined();
    root.dataset.theme = "light";
    runScript(true);
    expect((window as Memory).__restofyOriginalTheme).toBeUndefined();
  });
});
