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
const button = (name: string) => screen.getByRole("button", { name });
const press = (name: string) => fireEvent.click(button(name));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const seats = (container: HTMLElement) => container.querySelectorAll("[data-stage] .seat").length;

async function open(tables: Table[]) {
  api.listTables.mockResolvedValue(tables);
  const view = renderWithIntl(<TablesScreen />);
  await waitFor(() => expect(titles()).not.toHaveLength(0));
  return view;
}

function withoutAnimations() {
  press("Görünüm ayarları");
  fireEvent.click(screen.getByRole("switch", { name: "Animasyonlar", checked: true }));
  fireEvent.keyDown(document, { key: "Escape" });
}

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  role.current = "ADMIN";
  api.readQrCode.mockResolvedValue({ id: "qr", status: "active", version: 0 });
  vi.stubGlobal("scrollTo", vi.fn());
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a person who is not an administrator", () => {
  it("is offered no changes", async () => {
    role.current = "WAITER";
    await open([table("1"), table("2", { status: "passive" })]);
    expect(card("Masa 1").queryByRole("button")).not.toBeInTheDocument();
    expect(card("Masa 2").queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Yeni masa" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Görünüm ayarları" })).not.toBeInTheDocument();
    press("Liste görünümü");
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
  });
});

describe("the stage", () => {
  it("takes the place of the list and gives it back", async () => {
    await open([table("4", { name: "Balkon" })]);
    press("Balkon: Düzenle");
    expect(titles()).toEqual(["Balkon"]);
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Balkon" })).toHaveFocus();
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "instant" });

    press("Vazgeç");
    expect(screen.getByRole("searchbox")).toBeInTheDocument();
    expect(button("Balkon: Düzenle")).toHaveFocus();
    expect(api.updateTable).not.toHaveBeenCalled();
  });

  it("edits a table with its chairs", async () => {
    const { container } = await open([table("4")]);
    press("Masa 4: Düzenle");
    expect(seats(container)).toBe(4);
    press("Sandalye ekle");
    press("Sandalye ekle");
    press("Sandalye çıkar");
    expect(seats(container)).toBe(5);
    expect(screen.getByLabelText("Sandalye sayısı")).toHaveValue("5");
    type("Görünen ad (isteğe bağlı)", "Balkon");

    api.updateTable.mockResolvedValue(table("4", { name: "Balkon", capacity: 5, version: 1 }));
    press("Kaydet");
    expect(await screen.findByText("Masa kaydedildi")).toBeInTheDocument();
    expect(api.updateTable).toHaveBeenCalledWith(table("4"), { number: "4", name: "Balkon", capacity: 5 });
    expect(card("Balkon").getByText("5 kişilik")).toBeInTheDocument();
    expect(button("Balkon: Düzenle")).toHaveFocus();
  });

  it("creates a table and shows it, whatever was searched before", async () => {
    const { container } = await open(numbered(13));
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "3" } });
    press("Yeni masa");
    expect(titles()).toEqual(["Yeni masa"]);
    expect(seats(container)).toBe(0);
    expect(button("Sandalye çıkar")).toBeDisabled();
    expect(screen.getByText("sandalye yok")).toBeInTheDocument();
    type("Masa no", "14");
    type("Sandalye sayısı", "2x");
    expect(seats(container)).toBe(2);
    expect(container.querySelector("[data-stage] svg")).toHaveTextContent("14");

    api.createTable.mockResolvedValue(table("14", { capacity: 2 }));
    press("Masa oluştur");
    expect(await screen.findByText("Masa oluşturuldu")).toBeInTheDocument();
    expect(api.createTable).toHaveBeenCalledWith({ number: "14", name: "", capacity: 2 });
    expect(titles()).toEqual(["Masa 13", "Masa 14"]);
    expect(screen.getByRole("searchbox")).toHaveValue("");
    expect(button("Masa 14: Düzenle")).toHaveFocus();
  });

  it("says how many chairs it draws of a large table", async () => {
    const { container } = await open([table("4", { capacity: 30 })]);
    press("Masa 4: Düzenle");
    expect(seats(container)).toBe(12);
    expect(screen.getByText("Çizimde 12 sandalye görünür, kapasite 30 olarak kaydedilir.")).toBeInTheDocument();
    type("Sandalye sayısı", "0");
    expect(screen.getByLabelText("Sandalye sayısı")).toHaveValue("");
    expect(screen.queryByText(/Çizimde/)).not.toBeInTheDocument();
  });

  it("closes with Escape, but not while it saves", async () => {
    await open([table("4")]);
    press("Masa 4: Düzenle");
    let answer: (saved: Table) => void = () => {};
    api.updateTable.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    press("Kaydet");
    expect(button("Vazgeç")).toBeDisabled();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    await act(async () => answer(table("4", { version: 1 })));
    expect(screen.getByRole("searchbox")).toBeInTheDocument();

    press("Yeni masa");
    fireEvent.keyDown(document, { key: "a" });
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(button("Yeni masa")).toHaveFocus();
  });

  it("explains what is wrong with the number and leads there", async () => {
    await open([table("4")]);
    press("Yeni masa");
    press("Masa oluştur");
    const number = screen.getByLabelText("Masa no");
    expect(number).toHaveAccessibleDescription("Masa no yaz.");
    expect(number).toHaveFocus();

    type("Masa no", "4");
    expect(number).toBeValid();
    api.createTable.mockRejectedValue(new ApiError(409));
    press("Masa oluştur");
    await waitFor(() => expect(number).toHaveAccessibleDescription("Bu masa numarası kullanılıyor."));
  });

  it("stays open when the table could not be saved", async () => {
    await open([table("4")]);
    press("Masa 4: Düzenle");
    api.updateTable.mockRejectedValue(new ApiError(403));
    press("Kaydet");
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(button("Kaydet")).toBeInTheDocument();
  });
});

describe("the stage with motion", () => {
  const animate = vi.fn(() => ({}) as Animation);
  const moved = (element: unknown) => element !== null && animate.mock.contexts.includes(element);

  beforeEach(() => {
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    animate.mockClear();
    Element.prototype.animate = animate;
  });

  afterEach(() => {
    // @ts-expect-error jsdom has no such function
    delete Element.prototype.animate;
  });

  it("brings the table to the middle and back, and leaves nothing behind", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { container } = await open([table("4")]);
    press("Masa 4: Düzenle");
    const ghost = container.querySelector("[data-ghost]");
    expect(ghost).toHaveAttribute("inert");
    expect(moved(container.querySelector("[data-stage] svg"))).toBe(true);
    act(() => void vi.advanceTimersByTime(800));
    expect(container.querySelector("[data-ghost]")).toBeNull();

    animate.mockClear();
    press("Vazgeç");
    expect(moved(container.querySelector("li svg.table-drawing"))).toBe(true);
  });

  it("starts from the number in the list", async () => {
    const { container } = await open([table("4")]);
    press("Liste görünümü");
    press("Masa 4: Düzenle");
    expect(moved(container.querySelector("[data-stage] svg"))).toBe(true);
    press("Vazgeç");
    expect(button("Masa 4: Düzenle")).toHaveFocus();
  });

  it("lets chairs come and go over time", async () => {
    const { container } = await open([table("4")]);
    press("Masa 4: Düzenle");
    press("Sandalye çıkar");
    expect(seats(container)).toBe(4);
    await waitFor(() => expect(seats(container)).toBe(3), { timeout: 3000 });
  });

  it("sits people down at a table that was woken", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await open([table("4", { status: "passive" })]);
    await act(async () => {});
    act(() => void vi.advanceTimersByTime(2500));
    api.setTableActive.mockResolvedValue(table("4", { version: 1 }));
    press("Masa 4: Aktif et");
    const item = () => screen.getByRole("heading", { level: 2, name: "Masa 4" }).closest("li");
    await waitFor(() => expect(item()).toHaveClass("enter"));
    act(() => void vi.advanceTimersByTime(1500));
    expect(item()).not.toHaveClass("enter");
  });
});

describe("without animations", () => {
  it("edits in a plain window and remembers that", async () => {
    const { unmount } = await open([table("4")]);
    withoutAnimations();
    press("Masa 4: Düzenle");
    const dialog = within(screen.getByRole("dialog", { name: "Masayı düzenle" }));
    expect(dialog.getByLabelText("Kapasite (isteğe bağlı)")).toHaveValue("4");
    type("Kapasite (isteğe bağlı)", "");
    api.updateTable.mockResolvedValue(table("4", { capacity: null, version: 1 }));
    press("Kaydet");
    expect(await screen.findByText("Masa kaydedildi")).toBeInTheDocument();
    expect(api.updateTable).toHaveBeenCalledWith(table("4"), { number: "4", name: "", capacity: null });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    unmount();

    await open([table("4")]);
    press("Yeni masa");
    expect(screen.getByRole("dialog", { name: "Yeni masa" })).toBeInTheDocument();
    press("Vazgeç");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
  it("leads to the new table on its page once the window is closed", async () => {
    await open(numbered(12));
    withoutAnimations();
    press("Yeni masa");
    type("Masa no", "13");
    api.createTable.mockResolvedValue(table("13"));
    press("Masa oluştur");
    expect(await screen.findByText("Masa oluşturuldu")).toBeInTheDocument();
    expect(titles()).toEqual(["Masa 13"]);
    expect(button("Masa 13: Düzenle")).toHaveFocus();
  });
});

describe("a table", () => {
  it("is read again with its code", async () => {
    await open([table("4")]);
    await card("Masa 4").findByText("QR aktif");
    api.readTable.mockResolvedValue(table("4", { status: "occupied", version: 1 }));
    api.readQrCode.mockResolvedValue({ id: "qr", status: "inactive", version: 1 });
    press("Masa 4: Masayı yenile");
    press("Masa 4: Masayı yenile");
    expect(await screen.findByText("Masa 4 güncellendi")).toBeInTheDocument();
    expect(api.readTable).toHaveBeenCalledTimes(1);
    expect(card("Masa 4").getByText("Dolu")).toBeInTheDocument();
    expect(await card("Masa 4").findByText("QR kapalı")).toBeInTheDocument();
  });

  it("says why it could not be read again", async () => {
    await open([table("4")]);
    api.readTable.mockRejectedValue(new ApiError(503));
    press("Masa 4: Masayı yenile");
    expect(await screen.findByRole("alert")).toHaveTextContent("Servis şu anda yanıt vermiyor");
  });

  it("is taken out of use and back", async () => {
    await open([table("4")]);
    api.setTableActive.mockResolvedValue(table("4", { status: "passive", version: 1 }));
    press("Masa 4: Diğer işlemler");
    press("Kullanıma kapat");
    expect(await screen.findByText("Masa kullanıma kapatıldı")).toBeInTheDocument();
    expect(card("Masa 4").getByText("Pasif")).toBeInTheDocument();
    expect(button("Masa 4: Aktif et")).toHaveFocus();

    api.setTableActive.mockResolvedValue(table("4", { version: 2 }));
    press("Masa 4: Aktif et");
    expect(await screen.findByText("Masa aktif")).toBeInTheDocument();
    expect(api.setTableActive.mock.calls.map(([{ version }, active]) => [version, active])).toEqual([
      [0, false],
      [1, true],
    ]);
    expect(button("Masa 4: Düzenle")).toHaveFocus();
  });

  it("stays in use while it is occupied or being cleaned", async () => {
    await open([table("1", { status: "occupied" }), table("2", { status: "cleaning" })]);
    press("Masa 1: Diğer işlemler");
    expect(screen.getByRole("button", { name: /Kullanıma kapat/ })).toBeDisabled();
    expect(card("Masa 1").getByText("Açık oturum var")).toBeInTheDocument();
    press("Masa 2: Diğer işlemler");
    expect(card("Masa 2").getByText("Temizlik sürüyor")).toBeInTheDocument();
    press("Liste görünümü");
    const inUse = screen.getByRole("switch", { name: "Masa 1: kullanıma açık", checked: true });
    expect(inUse).toBeDisabled();
    expect(inUse).toHaveAttribute("title", "Dolu veya temizlikteki masa kapatılamaz");
  });

  it("is switched off in the list, where a passive one can be woken or edited", async () => {
    await open([table("4")]);
    press("Liste görünümü");
    expect(screen.queryByRole("button", { name: "Masa 4: Diğer işlemler" })).not.toBeInTheDocument();
    api.setTableActive.mockResolvedValue(table("4", { status: "passive", version: 1 }));
    fireEvent.click(screen.getByRole("switch", { name: "Masa 4: kullanıma açık" }));
    expect(await screen.findByText("Masa kullanıma kapatıldı")).toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    expect(button("Masa 4: Aktif et")).toBeInTheDocument();
    press("Masa 4: Diğer işlemler");
    press("Düzenle");
    expect(titles()).toEqual(["Masa 4"]);
    press("Vazgeç");
    expect(button("Masa 4: Diğer işlemler")).toHaveFocus();
  });

  it("is shown as it is now when a change came too late", async () => {
    await open([table("4")]);
    api.setTableActive.mockRejectedValue(new ApiError(409));
    api.readTable.mockResolvedValue(table("4", { status: "occupied", version: 3 }));
    press("Masa 4: Diğer işlemler");
    press("Kullanıma kapat");
    expect(await screen.findByRole("alert")).toHaveTextContent("Kayıt bu sırada değişti");
    expect(card("Masa 4").getByText("Dolu")).toBeInTheDocument();
  });
});

describe("all tables", () => {
  it("are confirmed to be up to date", async () => {
    await open([table("1")]);
    press("Tümünü yenile");
    expect(await screen.findByText("Masalar güncellendi")).toBeInTheDocument();
  });

  it("are not called up to date when they could not be read", async () => {
    await open([table("1")]);
    api.listTables.mockRejectedValue(new ApiError(0));
    press("Tümünü yenile");
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText("Masalar güncellendi")).not.toBeInTheDocument();
  });
});
