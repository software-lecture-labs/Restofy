import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderMenu } from "@/features/menu/testing/render-menu";

vi.mock("next-intl/server", () => ({ getLocale: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));

import { getLocale } from "next-intl/server";
import QrEntryPage, { generateMetadata } from "./page";

describe("QR entry page", () => {
  it.each([["tr", "Menüyü aç · Restofy"], ["en", "Open menu · Restofy"]])("is private and not indexed (%s)", async (locale, title) => {
    vi.mocked(getLocale).mockResolvedValue(locale as "tr" | "en");
    expect(await generateMetadata()).toEqual({ title, robots: { index: false, follow: false }, referrer: "no-referrer" });
  });

  it("asks for a new scan when opened without a QR fragment", async () => {
    window.history.replaceState(null, "", "/menu");
    renderMenu(<QrEntryPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("QR bağlantısı geçersiz");
  });
});
