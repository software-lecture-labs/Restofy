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
  archiveTable: vi.fn(),
  createQrCode: vi.fn(),
  rotateQrCode: vi.fn(),
  setQrCodeActive: vi.fn(),
  readQrImage: vi.fn(),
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
    type("Sandalye sayısı", "2");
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

  it("refuses a capacity it cannot save as it was typed", async () => {
    await open([table("4")]);
    press("Masa 4: Düzenle");
    type("Sandalye sayısı", "1000");
    const field = screen.getByLabelText("Sandalye sayısı");
    expect(field).toHaveValue("1000");
    expect(field).toHaveAccessibleDescription("Kapasite 1 ile 999 arasında bir tam sayı olmalı.");
    expect(field).toBeInvalid();
    press("Kaydet");
    expect(field).toHaveFocus();
    expect(api.updateTable).not.toHaveBeenCalled();

    press("Sandalye ekle");
    expect(field).toHaveValue("5");
    expect(field).toBeValid();
    expect(screen.queryByText(/1 ile 999/)).not.toBeInTheDocument();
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
    // Inside act, so that the timer that seats the guests is set before the clock moves on.
    await act(async () => press("Masa 4: Aktif et"));
    const item = () => screen.getByRole("heading", { level: 2, name: "Masa 4" }).closest("li");
    expect(item()).toHaveClass("enter");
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
    type("Kapasite (isteğe bağlı)", "2.5");
    expect(dialog.getByLabelText("Kapasite (isteğe bağlı)")).toHaveValue("2.5");
    expect(dialog.getByText("Kapasite 1 ile 999 arasında bir tam sayı olmalı.")).toBeInTheDocument();
    press("Kaydet");
    expect(dialog.getByLabelText("Kapasite (isteğe bağlı)")).toHaveFocus();
    expect(api.updateTable).not.toHaveBeenCalled();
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

  it("says when its code could not be read again", async () => {
    await open([table("4")]);
    await card("Masa 4").findByText("QR aktif");
    api.readTable.mockResolvedValue(table("4", { status: "occupied", version: 1 }));
    api.readQrCode.mockRejectedValue(new ApiError(503));
    press("Masa 4: Masayı yenile");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Masa 4 güncellendi ama QR bilgisi okunamadı. Tekrar deneyin.",
    );
    expect(screen.queryByText("Masa 4 güncellendi")).not.toBeInTheDocument();
    expect(card("Masa 4").getByText("Dolu")).toBeInTheDocument();
  });

  it.each([
    [{ id: "qr", status: "active", version: 0 }, "Masa 4 yenilenemedi. Sunucuya ulaşılamadı."],
    [new ApiError(503), "Masa 4 ve QR bilgisi yenilenemedi. Sunucuya ulaşılamadı."],
  ])("names what could not be read again", async (code, text) => {
    await open([table("4")]);
    await card("Masa 4").findByText("QR aktif");
    api.readTable.mockRejectedValue(new ApiError(0));
    if (code instanceof ApiError) api.readQrCode.mockRejectedValue(code);
    else api.readQrCode.mockResolvedValue(code);
    press("Masa 4: Masayı yenile");
    expect(await screen.findByRole("alert")).toHaveTextContent(text);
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
    const off = screen.getByRole("button", { name: /Kullanıma kapat/ });
    expect(off).toBeDisabled();
    expect(off).toHaveTextContent("Açık oturum var");
    press("Masa 2: Diğer işlemler");
    expect(card("Masa 2").getByRole("button", { name: /Kullanıma kapat/ })).toHaveTextContent("Temizlik sürüyor");
    press("Liste görünümü");
    const inUse = screen.getByRole("switch", { name: "Masa 1: kullanıma açık", checked: true });
    expect(inUse).toBeDisabled();
    expect(inUse).toHaveAttribute("title", "Dolu veya temizlikteki masa kapatılamaz");
  });

  it("is switched off in the list, where a passive one can be woken or edited", async () => {
    await open([table("4")]);
    press("Liste görünümü");
    press("Masa 4: Diğer işlemler");
    expect(screen.queryByRole("button", { name: /Kullanıma kapat/ })).not.toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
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

describe("deleting a table", () => {
  const dialog = () => within(screen.getByRole("dialog", { name: "Masa 4 silinsin mi?" }));

  it("archives it only once that is confirmed and lets it go", async () => {
    await open([table("4"), table("5")]);
    press("Masa 4: Diğer işlemler");
    press("Masayı sil");
    expect(dialog().getByText(/QR'ı iptal edilir ve masa numarası yeniden kullanılabilir/)).toBeInTheDocument();
    fireEvent.click(dialog().getByRole("button", { name: "Vazgeç" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(api.archiveTable).not.toHaveBeenCalled();

    api.archiveTable.mockResolvedValue(undefined);
    press("Masa 4: Diğer işlemler");
    press("Masayı sil");
    fireEvent.click(dialog().getByRole("button", { name: "Masayı sil" }));
    expect(await screen.findByText("Masa silindi")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(titles()).toEqual(["Masa 5"]);
    expect(api.archiveTable).toHaveBeenCalledWith(table("4"));
    expect(document.querySelector("[data-list]")).toHaveFocus();
  });

  it("is not offered while people sit at the table or it is being cleaned", async () => {
    await open([table("1", { status: "occupied" }), table("2", { status: "cleaning" })]);
    press("Masa 1: Diğer işlemler");
    const occupied = screen.getByRole("button", { name: /Masayı sil/ });
    expect(occupied).toBeDisabled();
    expect(occupied).toHaveTextContent("Açık oturum var");
    press("Masa 2: Diğer işlemler");
    expect(card("Masa 2").getByRole("button", { name: /Masayı sil/ })).toHaveTextContent("Temizlik sürüyor");
  });

  it("is offered for a passive table and in the list", async () => {
    await open([table("4", { status: "passive" }), table("5")]);
    press("Masa 4: Diğer işlemler");
    expect(button("Masayı sil")).toBeEnabled();
    fireEvent.keyDown(document, { key: "Escape" });
    press("Liste görünümü");
    press("Masa 5: Diğer işlemler");
    expect(button("Masayı sil")).toBeEnabled();
  });

  it.each([
    [table("4", { status: "occupied", version: 1 }), "Masa 4 silinemedi: masada açık oturum var.", "Dolu"],
    [table("4", { status: "cleaning", version: 1 }), "Masa 4 temizlik bitmeden silinemez.", "Temizlikte"],
    [table("4", { capacity: 6, version: 1 }), "Masa 4 bu sırada değişti, silinmedi.", "6 kişilik"],
  ])("explains why it was not archived and shows the table as it is now", async (now, reason, shown) => {
    await open([table("4")]);
    api.archiveTable.mockRejectedValue(new ApiError(409));
    api.readTable.mockResolvedValue(now);
    press("Masa 4: Diğer işlemler");
    press("Masayı sil");
    fireEvent.click(dialog().getByRole("button", { name: "Masayı sil" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(reason);
    expect(card("Masa 4").getByText(shown)).toBeInTheDocument();
  });

  it("lets the table go when the answer was lost but it is gone", async () => {
    await open([table("4"), table("5")]);
    api.archiveTable.mockRejectedValue(new ApiError(0));
    api.readTable.mockRejectedValue(new ApiError(404));
    press("Masa 4: Diğer işlemler");
    press("Masayı sil");
    fireEvent.click(dialog().getByRole("button", { name: "Masayı sil" }));
    expect(await screen.findByText("Masa silindi")).toBeInTheDocument();
    expect(titles()).toEqual(["Masa 5"]);
    expect(api.archiveTable).toHaveBeenCalledTimes(1);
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

describe("the QR code of a table", () => {
  const active = { id: "qr", status: "active", version: 0 } as const;
  const inactive = { id: "qr", status: "inactive", version: 1 } as const;
  const saved = vi.fn();

  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => "blob:qr");
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      saved(this.download);
    });
    api.readQrImage.mockResolvedValue(new Blob(["png"], { type: "image/png" }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("is created for a table that has none", async () => {
    api.readQrCode.mockResolvedValue(null);
    await open([table("4")]);
    await card("Masa 4").findByText("QR yok");
    api.createQrCode.mockResolvedValue(active);
    press("Masa 4: QR oluştur");
    expect(await screen.findByText("QR oluşturuldu")).toBeInTheDocument();
    expect(card("Masa 4").getByText("QR aktif")).toBeInTheDocument();
    expect(api.createQrCode).toHaveBeenCalledWith("id-4");
    expect(button("Masa 4: QR önizle")).toBeInTheDocument();
  });

  it("is shown in a window and saved from there", async () => {
    await open([table("4")]);
    await card("Masa 4").findByText("QR aktif");
    press("Masa 4: QR önizle");
    const dialog = within(screen.getByRole("dialog", { name: "Masa 4" }));
    expect(await dialog.findByRole("img", { name: "Masa 4 QR kodu" })).toHaveAttribute("src", "blob:qr");
    expect(dialog.getByText("QR aktif.")).toBeInTheDocument();
    expect(api.readQrImage).toHaveBeenCalledWith("id-4", active, "image");

    fireEvent.click(dialog.getByRole("button", { name: "QR indir" }));
    expect(saved).toHaveBeenCalledWith("masa-4-qr.png");
    expect(api.readQrImage).toHaveBeenCalledTimes(1);

    fireEvent.click(dialog.getByRole("button", { name: "Kapat" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:qr");
  });

  it("says why it cannot be shown", async () => {
    await open([table("4")]);
    await card("Masa 4").findByText("QR aktif");
    api.readQrImage.mockRejectedValue(new ApiError(503));
    api.readTable.mockResolvedValue(table("4"));
    press("Masa 4: QR önizle");
    const dialog = within(screen.getByRole("dialog", { name: "Masa 4" }));
    expect(await dialog.findByText(/Servis şu anda yanıt vermiyor/)).toBeInTheDocument();
    expect(dialog.queryByRole("button", { name: "QR indir" })).not.toBeInTheDocument();
  });

  it("is downloaded from the card under the number of the table", async () => {
    await open([table("Bahçe 1")]);
    await card("Bahçe 1").findByText("QR aktif");
    press("Bahçe 1: QR indir");
    await waitFor(() => expect(saved).toHaveBeenCalledWith("masa-Bahçe-1-qr.png"));
    expect(api.readQrImage).toHaveBeenCalledWith("id-Bahçe 1", active, "download");
  });

  it("is renewed only once that is confirmed", async () => {
    await open([table("4")]);
    await card("Masa 4").findByText("QR aktif");
    press("Masa 4: Diğer işlemler");
    press("QR'ı yenile");
    const dialog = within(screen.getByRole("dialog", { name: "QR yenilensin mi?" }));
    expect(dialog.getByText(/Basılı QR artık çalışmaz/)).toBeInTheDocument();
    fireEvent.click(dialog.getByRole("button", { name: "Vazgeç" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(api.rotateQrCode).not.toHaveBeenCalled();

    api.rotateQrCode.mockResolvedValue({ id: "qr-2", status: "active", version: 0 });
    press("Masa 4: Diğer işlemler");
    press("QR'ı yenile");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "QR'ı yenile" }));
    expect(await screen.findByText("QR yenilendi")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(api.rotateQrCode).toHaveBeenCalledWith("id-4", active);
  });

  it("is turned off and on", async () => {
    await open([table("4")]);
    await card("Masa 4").findByText("QR aktif");
    api.setQrCodeActive.mockResolvedValue(inactive);
    press("Masa 4: Diğer işlemler");
    press("QR'ı kapat");
    expect(await screen.findByText("QR kapatıldı")).toBeInTheDocument();
    expect(card("Masa 4").getByText("QR kapalı")).toBeInTheDocument();

    press("Masa 4: Diğer işlemler");
    expect(screen.queryByRole("button", { name: "QR'ı yenile" })).not.toBeInTheDocument();
    api.setQrCodeActive.mockResolvedValue({ ...active, version: 2 });
    press("QR'ı aç");
    expect(await screen.findByText("QR açıldı")).toBeInTheDocument();
    expect(api.setQrCodeActive.mock.calls).toEqual([
      ["id-4", active, false],
      ["id-4", inactive, true],
    ]);
  });

  it("is read again, not made again, when the answer was lost", async () => {
    api.readQrCode.mockResolvedValue(null);
    await open([table("4")]);
    await card("Masa 4").findByText("QR yok");
    api.createQrCode.mockRejectedValue(new ApiError(0));
    api.readTable.mockResolvedValue(table("4"));
    api.readQrCode.mockResolvedValue(active);
    press("Masa 4: QR oluştur");
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(await card("Masa 4").findByText("QR aktif")).toBeInTheDocument();
    expect(api.createQrCode).toHaveBeenCalledTimes(1);
  });

  it("is made when a passive table without one is woken", async () => {
    api.readQrCode.mockResolvedValue(null);
    await open([table("4", { status: "passive" })]);
    await card("Masa 4").findByText("QR yok");
    expect(screen.queryByRole("button", { name: "Masa 4: QR oluştur" })).not.toBeInTheDocument();
    api.setTableActive.mockResolvedValue(table("4", { version: 1 }));
    api.createQrCode.mockResolvedValue(active);
    press("Masa 4: QR oluştur ve aktif et");
    expect(await screen.findByText("QR oluşturuldu, masa aktif")).toBeInTheDocument();
    expect(api.setTableActive).toHaveBeenCalledWith(table("4", { status: "passive" }), true);
    expect(card("Masa 4").getByText("QR aktif")).toBeInTheDocument();
  });

  it("is turned on when a passive table is woken", async () => {
    api.readQrCode.mockResolvedValue(inactive);
    await open([table("4", { status: "passive" })]);
    await card("Masa 4").findByText("QR kapalı");
    press("Masa 4: Diğer işlemler");
    expect(screen.getByRole("button", { name: "QR önizle" })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    api.setTableActive.mockResolvedValue(table("4", { version: 1 }));
    api.setQrCodeActive.mockResolvedValue({ ...active, version: 2 });
    press("Masa 4: QR'ı aç ve aktif et");
    expect(await screen.findByText("Masa aktif")).toBeInTheDocument();
    expect(api.setQrCodeActive).toHaveBeenCalledWith("id-4", inactive, true);
    expect(card("Masa 4").getByText("QR aktif")).toBeInTheDocument();
  });

  it("is offered in the list as on the card", async () => {
    api.readQrCode.mockResolvedValue(null);
    await open([table("4")]);
    press("Liste görünümü");
    api.createQrCode.mockResolvedValue(active);
    fireEvent.click(await screen.findByRole("button", { name: "Masa 4: QR oluştur" }));
    expect(await screen.findByText("QR oluşturuldu")).toBeInTheDocument();
    expect(button("Masa 4: QR indir")).toBeInTheDocument();
  });
});
