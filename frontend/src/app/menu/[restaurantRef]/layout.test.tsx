import { describe, expect, it, vi } from "vitest";
vi.mock("next-intl/server", () => ({ getLocale: vi.fn(), getMessages: vi.fn() }));
import { getLocale } from "next-intl/server";
import { generateMetadata } from "./layout";

describe("menu metadata", () => {
  it.each([["tr", "Menü · Restofy"], ["en", "Menu · Restofy"]])("localizes the title in %s", async (locale, title) => {
    vi.mocked(getLocale).mockResolvedValue(locale as "tr" | "en");
    expect(await generateMetadata()).toEqual({
      title,
      robots: { index: false, follow: false },
    });
  });
});
