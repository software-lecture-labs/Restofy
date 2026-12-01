import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import tr from "@/shared/lib/i18n/messages/tr.json";
import { renderMenu } from "../testing/render-menu";
import { MenuHeader } from "./menu-header";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/shared/lib/i18n/actions", () => ({ setLocale: vi.fn() }));

describe("MenuHeader", () => {
  it("offers a language switch but no theme switch: the menu is light only", () => {
    renderMenu(<MenuHeader homeHref="/menu/r" />);
    expect(screen.getByRole("button", { name: /Dil/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: tr.theme.toggle })).not.toBeInTheDocument();
  });
});
