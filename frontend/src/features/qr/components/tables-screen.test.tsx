import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@test/render-with-intl";
import { ApiError } from "@/shared/lib/api";
import type { Table } from "../model/table";

const api = vi.hoisted(() => ({
  listTables: vi.fn(),
  readQrCode: vi.fn(),
  readTable: vi.fn(),
  createTable: vi.fn(),
  updateTable: vi.fn(),
  setTableActive: vi.fn(),
}));
const role = vi.hoisted(() => ({ current: "ADMIN" as string | null }));
vi.mock("../api/tables-api", () => api);
vi.mock("@/features/auth", () => ({ useStaffRole: () => role.current }));

import { TablesScreen } from "./tables-screen";

const table = (number: string, more: Partial<Table> = {}): Table => ({
  id: `id-${number}`,
  number,
  name: "",
  capacity: 4,
  status: "free",
  version: 0,
  ...more,
});
const numbered = (count: number) => Array.from({ length: count }, (_, index) => table(String(index + 1)));
const titles = () => screen.queryAllByRole("heading", { level: 2 }).map(({ textContent }) => textContent);
const card = (title: string) => within(screen.getByRole("heading", { level: 2, name: title }).closest("li")!);
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const search = (value: string) => fireEvent.change(screen.getByRole("searchbox"), { target: { value } });

async function open(tables: Table[]) {
  api.listTables.mockResolvedValue(tables);
  const view = renderWithIntl(<TablesScreen />);
  await waitFor(() => expect(titles()).not.toHaveLength(0));
  return view;
}

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  role.current = "ADMIN";
  api.readQrCode.mockResolvedValue({ id: "qr", status: "active", version: 0 });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("TablesScreen", () => {
  it("says that the tables are loading and then shows them the way people count", async () => {
    api.listTables.mockResolvedValue([table("10"), table("2"), table("1")]);
    renderWithIntl(<TablesScreen />);
    expect(screen.getByRole("status")).toHaveTextContent("Masalar yükleniyor");

    await waitFor(() => expect(titles()).toEqual(["Masa 1", "Masa 2", "Masa 10"]));
    expect(screen.getByRole("status")).toHaveTextContent("3 masa gösteriliyor");
  });

  it("counts the tables by state", async () => {
    await open([
      table("1"),
      table("2", { status: "occupied" }),
      table("3", { status: "occupied" }),
      table("4", { status: "cleaning" }),
      table("5", { status: "passive" }),
    ]);
    const summary = within(screen.getByRole("group", { name: "Masa özeti" }));
    expect(summary.getAllByRole("definition").map(({ textContent }) => textContent)).toEqual(["5", "1", "2", "1", "1"]);
  });

  it("shows the name, the capacity and both states of a table", async () => {
    api.readQrCode.mockImplementation(async (id: string) => {
      if (id === "id-1") return { id: "qr", status: "active", version: 0 };
      if (id === "id-2") return { id: "qr", status: "inactive", version: 0 };
      if (id === "id-Bahçe 1") return null;
      throw new ApiError(503);
    });
    await open([
      table("1", { name: "Pencere kenarı", capacity: 2, status: "occupied" }),
      table("2", { status: "cleaning" }),
      table("3", { capacity: null, status: "passive" }),
      table("Bahçe 1", { capacity: 6 }),
    ]);

    expect(await card("Pencere kenarı").findByText("QR aktif")).toBeInTheDocument();
    expect(card("Pencere kenarı").getByText("2 kişilik")).toBeInTheDocument();
    expect(card("Pencere kenarı").getByText("Dolu")).toBeInTheDocument();
    expect(card("Masa 2").getByText("QR kapalı")).toBeInTheDocument();
    expect(card("Masa 2").getByText("Temizlikte")).toBeInTheDocument();
    expect(card("Bahçe 1").getByText("QR yok")).toBeInTheDocument();
    expect(card("Masa 3").getByText("QR okunamadı")).toBeInTheDocument();
    expect(card("Masa 3").getByText("Kapasite girilmedi")).toBeInTheDocument();
    expect(card("Masa 3").getByText("Pasif")).toBeInTheDocument();
  });

  it("names the number of a named table too", async () => {
    await open([table("7", { name: "Pencere kenarı" })]);
    expect(card("Pencere kenarı").getByText(/7,/)).toBeInTheDocument();
  });

  it("shows a waiter the tables but neither asks for nor mentions QR codes", async () => {
    role.current = "WAITER";
    await open([table("1")]);
    expect(card("Masa 1").getByText("Boş")).toBeInTheDocument();
    expect(screen.queryByText(/QR/)).not.toBeInTheDocument();
    expect(api.readQrCode).not.toHaveBeenCalled();
  });

  it("tells kitchen staff that the tables are not theirs to see, without asking for them", async () => {
    role.current = "KITCHEN";
    renderWithIntl(<TablesScreen />);
    expect(screen.getByText("Masalar ekranını yalnızca yöneticiler ve garsonlar görebilir.")).toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(api.listTables).not.toHaveBeenCalled();
    expect(api.readQrCode).not.toHaveBeenCalled();
  });

  it("searches and filters, and leads back when nothing is left", async () => {
    await open([table("1", { name: "Balkon" }), table("2"), table("3", { status: "passive" })]);

    press("Pasif");
    expect(titles()).toEqual(["Masa 3"]);
    press("Aktif");
    expect(titles()).toEqual(["Balkon", "Masa 2"]);
    search("balk");
    expect(titles()).toEqual(["Balkon"]);
    search("yok böyle");
    expect(titles()).toEqual([]);
    expect(screen.getByText("Aramaya veya filtreye uyan masa yok.")).toBeInTheDocument();

    press("Filtreyi temizle");
    expect(titles()).toEqual(["Balkon", "Masa 2", "Masa 3"]);
    expect(screen.getByRole("searchbox")).toHaveValue("");
    expect(screen.getByRole("searchbox")).toHaveFocus();
  });

  it("shows twelve tables at a time and asks only for their codes", async () => {
    await open(numbered(14));
    expect(titles()).toHaveLength(12);
    expect(api.readQrCode).toHaveBeenCalledTimes(12);
    expect(screen.getByText("14 masadan 1–12")).toBeInTheDocument();

    press("Sonraki");
    expect(titles()).toEqual(["Masa 13", "Masa 14"]);
    expect(screen.getByText("14 masadan 13–14")).toBeInTheDocument();
    await waitFor(() => expect(api.readQrCode).toHaveBeenCalledTimes(14));

    search("1");
    expect(titles()[0]).toBe("Masa 1");
  });

  it("has no pages when everything fits", async () => {
    await open(numbered(12));
    expect(screen.queryByRole("navigation", { name: "Sayfalar" })).not.toBeInTheDocument();
  });

  it("moves to the beginning of the list with another page", async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    try {
      await open(numbered(14));
      press("Sayfa 2");
      expect(scrollIntoView).toHaveBeenCalledWith({ block: "start", behavior: "auto" });
    } finally {
      // @ts-expect-error jsdom has no such function
      delete Element.prototype.scrollIntoView;
    }
  });

  it("offers a plain list and remembers it in this browser", async () => {
    const { unmount, container } = await open([table("4", { status: "occupied" })]);
    expect(container.querySelector("svg.table-drawing")).not.toBeNull();

    press("Liste görünümü");
    expect(container.querySelector("svg.table-drawing")).toBeNull();
    expect(card("Masa 4").getByText("Dolu")).toBeInTheDocument();
    expect(await card("Masa 4").findByText("QR aktif")).toBeInTheDocument();
    unmount();

    await open([table("4")]);
    expect(screen.getByRole("button", { name: "Liste görünümü", pressed: true })).toBeInTheDocument();
  });

  it("explains why there are no tables to show and tries again", async () => {
    api.listTables.mockRejectedValueOnce(new ApiError(503)).mockResolvedValueOnce([table("1")]);
    renderWithIntl(<TablesScreen />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Servis şu anda yanıt vermiyor");
    press("Tekrar dene");
    await waitFor(() => expect(titles()).toEqual(["Masa 1"]));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("reads everything again on request, and only once at a time", async () => {
    await open([table("1")]);
    api.listTables.mockResolvedValue([table("1"), table("2")]);
    press("Tümünü yenile");
    press("Tümünü yenile");

    await waitFor(() => expect(titles()).toEqual(["Masa 1", "Masa 2"]));
    expect(api.listTables).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(api.readQrCode).toHaveBeenCalledTimes(3));
  });

  it("keeps showing the tables when reading them again fails", async () => {
    await open([table("1")]);
    api.listTables.mockRejectedValue(new ApiError(0));
    press("Tümünü yenile");

    expect(await screen.findByRole("alert")).toHaveTextContent("Sunucuya ulaşılamadı");
    expect(titles()).toEqual(["Masa 1"]);
  });

  it("goes back to a page that still exists", async () => {
    await open(numbered(13));
    press("Sayfa 2");
    api.listTables.mockResolvedValue(numbered(12));
    press("Tümünü yenile");
    await waitFor(() => expect(titles()).toHaveLength(12));
  });

  it("says that the restaurant has no tables yet", async () => {
    api.listTables.mockResolvedValue([]);
    renderWithIntl(<TablesScreen />);
    expect(await screen.findByText("Henüz masa yok.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Filtreyi temizle" })).not.toBeInTheDocument();
  });

  it("moves the chairs in once, when the screen opens", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const media = { matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() };
    vi.stubGlobal("matchMedia", () => media);
    const { container } = await open([table("1")]);
    const list = container.querySelector("ul")!;
    expect(list).toHaveClass("enter");

    // The timer starts in an effect, which may come after the list itself.
    await act(async () => {});
    await act(async () => void vi.advanceTimersByTime(2000));
    expect(list).not.toHaveClass("enter");
  });

  it("moves nothing for a person who asked for less motion", async () => {
    const { container } = await open([table("1")]);
    expect(container.querySelector("ul")).not.toHaveClass("enter");
  });
});
