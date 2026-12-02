import { screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@test/render-with-intl";

const redirect = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  redirect,
  usePathname: () => "/admin/tables",
}));
vi.mock("@/features/auth", () => ({
  useSignOut: () => ({ signOut: vi.fn(), signingOut: false }),
  StaffGate: ({ children }: { children: ReactNode }) => <div data-testid="gate">{children}</div>,
}));
vi.mock("@/features/qr", () => ({ TablesScreen: () => <p>tables screen</p> }));
vi.mock("@/features/kitchen", () => ({ KitchenScreen: () => <p>kitchen screen</p> }));
vi.mock("@/features/waiter", () => ({
  WaiterPanel: ({ children }: { children: ReactNode }) => <div data-testid="waiter-panel">{children}</div>,
  WaiterTablesScreen: () => <p>waiter tables</p>,
  WaiterCallsScreen: () => <p>waiter calls</p>,
  WaiterQueueScreen: () => <p>waiter queue</p>,
  WaiterOrdersScreen: () => <p>waiter orders</p>,
}));
vi.mock("next-intl/server", () => ({ getTranslations: async (scope: string) => (key: string) => `${scope}.${key}` }));
vi.mock("@/shared/lib/theme/actions", () => ({ setTheme: vi.fn() }));

import * as kitchen from "./kitchen/page";
import AdminLayout, { metadata } from "./layout";
import * as menu from "./menu/page";
import AdminIndexPage from "./page";
import * as tables from "./tables/page";
import * as waiterCalls from "./waiter/calls/page";
import WaiterLayout from "./waiter/layout";
import * as waiterOrders from "./waiter/orders/page";
import * as waiter from "./waiter/page";
import * as waiterQueue from "./waiter/queue/page";

describe("admin routes", () => {
  it("keeps the panel out of search engines", () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  it("opens the first section", () => {
    AdminIndexPage();
    expect(redirect).toHaveBeenCalledWith("/admin/tables");
  });

  it.each([
    ["tables", tables, "Masalar"],
    ["kitchen", kitchen, "Mutfak"],
    ["menu", menu, "Menü yönetimi"],
  ])("renders %s inside the panel, behind the session check, with its own title", async (key, page, heading) => {
    renderWithIntl(
      <AdminLayout>
        <page.default />
      </AdminLayout>,
    );
    expect(within(screen.getByTestId("gate")).getByRole("heading", { level: 1, name: heading })).toBeInTheDocument();
    expect(await page.generateMetadata()).toEqual({ title: `admin.sections.${key}.title | Restofy` });
  });

  it.each([
    [waiter, "waiter tables", "admin.sections.waiter.title | Restofy"],
    [waiterCalls, "waiter calls", "waiter.pages.calls | admin.sections.waiter.title | Restofy"],
    [waiterQueue, "waiter queue", "waiter.pages.queue | admin.sections.waiter.title | Restofy"],
    [waiterOrders, "waiter orders", "waiter.pages.orders | admin.sections.waiter.title | Restofy"],
  ])("renders the waiter screen %# inside the waiter section of the panel", async (page, text, title) => {
    renderWithIntl(
      <AdminLayout>
        <WaiterLayout>
          <page.default />
        </WaiterLayout>
      </AdminLayout>,
    );
    const gate = screen.getByTestId("gate");
    expect(within(gate).getByRole("heading", { level: 1, name: "Garson" })).toBeInTheDocument();
    expect(within(screen.getByTestId("waiter-panel")).getByText(text)).toBeInTheDocument();
    expect(await page.generateMetadata()).toEqual({ title });
  });

  it("shows the tables on their page", () => {
    renderWithIntl(<tables.default />);
    expect(screen.getByText("tables screen")).toBeInTheDocument();
  });

  it("shows the kitchen on its page", () => {
    renderWithIntl(<kitchen.default />);
    expect(screen.getByText("kitchen screen")).toBeInTheDocument();
  });
});
