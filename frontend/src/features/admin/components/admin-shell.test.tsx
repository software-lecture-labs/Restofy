import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@test/render-with-intl";

const usePathname = vi.hoisted(() => vi.fn());
const useSignOut = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ usePathname }));
vi.mock("@/features/auth", () => ({ useSignOut }));
vi.mock("@/shared/lib/theme/actions", () => ({ setTheme: vi.fn() }));

import { AdminPage } from "./admin-page";
import { AdminShell } from "./admin-shell";
import { FlipTile } from "./flip-tile";

const signOut = vi.fn();

beforeEach(() => {
  usePathname.mockReturnValue("/admin/kitchen");
  signOut.mockClear();
  useSignOut.mockReturnValue({ signOut, signingOut: false });
});

afterEach(() => {
  vi.useRealTimers();
});

const nav = () => screen.getByRole("navigation", { name: "Yönetim bölümleri" });

describe("AdminShell", () => {
  it("lists every section and renders the page inside the main landmark", () => {
    renderWithIntl(<AdminShell>İçerik</AdminShell>);

    const links = within(nav()).getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Masalar", "/admin/tables"],
      ["Mutfak", "/admin/kitchen"],
      ["Garson", "/admin/waiter"],
      ["Menü yönetimi", "/admin/menu"],
    ]);
    expect(screen.getByRole("main")).toHaveTextContent("İçerik");
  });

  it.each(["/admin/kitchen", "/admin/kitchen/reports"])("marks only the section of %s as current", (path) => {
    usePathname.mockReturnValue(path);
    renderWithIntl(<AdminShell>İçerik</AdminShell>);

    expect(within(nav()).getByRole("link", { current: "page" })).toHaveTextContent("Mutfak");
  });

  it("does not mark a section whose path only starts with the same letters", () => {
    usePathname.mockReturnValue("/admin/kitchen-archive");
    renderWithIntl(<AdminShell>İçerik</AdminShell>);

    expect(within(nav()).queryByRole("link", { current: "page" })).not.toBeInTheDocument();
  });

  it("says in the breadcrumb where the person is", () => {
    renderWithIntl(<AdminShell>İçerik</AdminShell>);

    const breadcrumb = within(within(screen.getByRole("main")).getByRole("navigation", { name: "Konum" }));
    expect(breadcrumb.getByRole("link", { name: "Yönetim" })).toHaveAttribute("href", "/admin");
    expect(breadcrumb.getByText("Mutfak")).toHaveAttribute("aria-current", "page");
  });

  it("leaves the section out of the breadcrumb on a path outside every section", () => {
    usePathname.mockReturnValue("/admin/other");
    renderWithIntl(<AdminShell>İçerik</AdminShell>);

    expect(within(screen.getByRole("navigation", { name: "Konum" })).getAllByRole("listitem")).toHaveLength(1);
  });

  it("offers the skip link and the logo link", () => {
    renderWithIntl(<AdminShell>İçerik</AdminShell>);

    expect(screen.getByRole("link", { name: "İçeriğe geç" })).toHaveAttribute("href", "#admin-content");
    expect(screen.getByRole("main")).toHaveAttribute("id", "admin-content");
    expect(screen.getByRole("link", { name: "Restofy yönetim ana sayfası" })).toHaveAttribute("href", "/admin");
  });

  it("keeps the account page, the theme and the sign-out in the account menu", () => {
    renderWithIntl(<AdminShell>İçerik</AdminShell>);

    const link = screen.getByRole("link", { name: "Hesap bilgilerim", hidden: true });
    const menu = link.closest<HTMLElement>("[popover]")!;
    expect(screen.getByRole("button", { name: "Hesabım" })).toHaveAttribute("popovertarget", menu.id);
    expect(link).toHaveAttribute("href", "/");
    expect(within(menu).getAllByRole("button", { hidden: true })).toEqual([
      screen.getByRole("button", { name: "Açık ve koyu tema arasında geçiş yap", hidden: true }),
      screen.getByRole("button", { name: "Çıkış yap", hidden: true }),
    ]);
  });

  it("signs out", () => {
    renderWithIntl(<AdminShell>İçerik</AdminShell>);

    fireEvent.click(screen.getByRole("button", { name: "Çıkış yap", hidden: true }));
    expect(signOut).toHaveBeenCalledOnce();
  });

  it("does not take a second sign-out while the first one runs", () => {
    useSignOut.mockReturnValue({ signOut, signingOut: true });
    renderWithIntl(<AdminShell>İçerik</AdminShell>);

    expect(screen.getByRole("button", { name: "Çıkış yapılıyor…", hidden: true })).toBeDisabled();
  });

  it("shows the time and moves it on with the minute", () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 1, 9, 41, 30) });
    renderWithIntl(<AdminShell>İçerik</AdminShell>);
    expect(screen.getByText("09:41")).toBeInTheDocument();
    expect(screen.getByText("1 Aralık Salı")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(31_000);
    });
    expect(screen.getByText("09:42")).toBeInTheDocument();
  });
});

describe("the date", () => {
  it("moves on at midnight and turns over only the words that change", () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 1, 23, 59, 50) });
    const { container } = renderWithIntl(<AdminShell>İçerik</AdminShell>);
    const words = () => [...container.querySelectorAll(".flip-word")];
    const before = words();
    expect(before.map((word) => word.textContent)).toEqual(["1", "Aralık", "Salı"]);

    act(() => {
      vi.advanceTimersByTime(11_000);
    });
    expect(words().map((word) => word.textContent)).toEqual(["2", "Aralık", "Çarşamba"]);
    expect(words().map((word, index) => word === before[index])).toEqual([false, true, false]);
  });
});

describe("FlipTile", () => {
  it("turns the old digits over to the new ones", () => {
    const { container, rerender } = render(<FlipTile value="41" />);
    expect(container.querySelector(".flip-upper")).not.toBeInTheDocument();

    rerender(<FlipTile value="42" />);
    expect(container.querySelector(".flip-upper")).toHaveTextContent("41");
    expect(container.querySelector(".flip-lower")).toHaveTextContent("42");
  });
});

describe("AdminPage", () => {
  it("says that the content is missing until a page adds its own", () => {
    renderWithIntl(<AdminPage section="waiter" />);

    expect(screen.getByRole("heading", { level: 1, name: "Garson" })).toBeInTheDocument();
    expect(screen.getByText("Bu sayfanın içeriği henüz eklenmedi.")).toBeInTheDocument();
  });

  it("shows the content of the page instead", () => {
    renderWithIntl(<AdminPage section="tables">Masa listesi</AdminPage>);

    expect(screen.getByText("Masa listesi")).toBeInTheDocument();
    expect(screen.queryByText("Bu sayfanın içeriği henüz eklenmedi.")).not.toBeInTheDocument();
  });
});
