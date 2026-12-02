import { act, renderHook } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import tr from "@/shared/lib/i18n/messages/tr.json";
import { ApiError } from "@/shared/lib/api";
import { aCall, aFreeTable, anOrder, aTable, ids } from "../testing/fixtures";

const api = vi.hoisted(() => ({
  claimCall: vi.fn(),
  resolveCall: vi.fn(),
  serveOrder: vi.fn(),
  readServeCommand: vi.fn(),
  closeTable: vi.fn(),
  markTableCleaned: vi.fn(),
  readTableCommand: vi.fn(),
}));
vi.mock("../api/waiter-api", () => api);

import { intents, useWaiterActions } from "./use-waiter-actions";

const wrapper = ({ children }: { children: ReactNode }) => (
  <NextIntlClientProvider locale="tr" messages={tr}>
    {children}
  </NextIntlClientProvider>
);

const refresh = vi.fn();
const notify = vi.fn();
const setup = () => renderHook(() => useWaiterActions({ refresh, notify }), { wrapper });
const keysSent = (mock: ReturnType<typeof vi.fn>) => mock.mock.calls.map((call) => call.at(-1));

beforeEach(() => {
  for (const mock of Object.values(api)) mock.mockReset();
  refresh.mockReset();
  notify.mockReset();
});

describe("claim and resolve", () => {
  it("claims with the version the waiter saw and says so", async () => {
    api.claimCall.mockResolvedValue(aCall({ status: "CLAIMED" }));
    const { result } = setup();

    const outcome = await act(() => result.current.claim(aCall({ version: 2 }), aTable()));

    expect(outcome.ok).toBe(true);
    expect(api.claimCall).toHaveBeenCalledWith(ids.call, 2, expect.stringMatching(/^w-/));
    expect(notify).toHaveBeenCalledWith("Masa 12 çağrısını üstlendiniz.");
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("explains a conflict by its code and forgets the key, so a later try is a new command", async () => {
    api.resolveCall
      .mockRejectedValueOnce(new ApiError(409, undefined, { code: "CALL_ALREADY_RESOLVED" }))
      .mockResolvedValueOnce(aCall({ status: "RESOLVED" }));
    const { result } = setup();

    const first = await act(() => result.current.resolve(aCall(), undefined));
    await act(() => result.current.resolve(aCall(), undefined));

    expect(first).toEqual({ ok: false, uncertain: false, problem: expect.objectContaining({ code: "CALL_ALREADY_RESOLVED" }) });
    expect(notify).toHaveBeenCalledWith("Bu çağrı zaten çözülmüş.", "problem");
    expect(notify).toHaveBeenLastCalledWith("bilinmeyen masa çağrısı çözüldü.");
    const [key1, key2] = keysSent(api.resolveCall);
    expect(key1).not.toBe(key2);
  });

  it("keeps the key after a lost answer, so pressing again repeats the same command", async () => {
    api.claimCall.mockRejectedValueOnce(new ApiError(0)).mockResolvedValueOnce(aCall({ status: "CLAIMED" }));
    const { result } = setup();

    const first = await act(() => result.current.claim(aCall(), aTable()));
    await act(() => result.current.claim(aCall(), aTable()));

    expect(first).toMatchObject({ ok: false, uncertain: true });
    expect(notify.mock.calls[0][0]).toContain("Aynı düğmeye yeniden basmak güvenlidir");
    const [key1, key2] = keysSent(api.claimCall);
    expect(key1).toBe(key2);
  });

  it("tells which intent is on its way", async () => {
    let answer: (value: unknown) => void = () => {};
    api.claimCall.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { result } = setup();

    let pending: Promise<unknown> = Promise.resolve();
    act(() => {
      pending = result.current.claim(aCall(), aTable());
    });
    expect(result.current.isBusy(intents.claim(aCall()))).toBe(true);
    await act(async () => {
      answer(aCall());
      await pending;
    });
    expect(result.current.isBusy(intents.claim(aCall()))).toBe(false);
  });
});

describe("serve", () => {
  it("sends the session and version of the order the waiter saw", async () => {
    api.serveOrder.mockResolvedValue({ status: "CONFIRMED" });
    const { result } = setup();

    await act(() => result.current.serve(anOrder()));

    expect(api.serveOrder).toHaveBeenCalledWith(
      ids.order,
      { tableSessionId: ids.session, expectedVersion: 4 },
      expect.any(String),
    );
    expect(notify).toHaveBeenCalledWith("Sipariş A-1042 servis edildi.");
  });

  it("keeps the key while the result is unknown", async () => {
    api.serveOrder
      .mockRejectedValueOnce(new ApiError(504, undefined, { code: "SERVE_RESULT_UNKNOWN", commandId: ids.command }))
      .mockResolvedValueOnce({ status: "CONFIRMED" });
    const { result } = setup();

    const first = await act(() => result.current.serve(anOrder()));
    await act(() => result.current.serve(anOrder()));

    expect(first).toMatchObject({ ok: false, uncertain: true, problem: { commandId: ids.command } });
    const [key1, key2] = keysSent(api.serveOrder);
    expect(key1).toBe(key2);
  });

  it("does not send an order without a version", async () => {
    const { result } = setup();
    const outcome = await act(() => result.current.serve(anOrder({ version: null })));
    expect(outcome).toMatchObject({ ok: false, problem: { code: "ORDER_VERSION_CONFLICT" } });
    expect(api.serveOrder).not.toHaveBeenCalled();
  });

  it.each([
    [{ status: "CONFIRMED", reconciliation: null }, "Sipariş A-1042 servis edildi.", undefined],
    [{ status: "REJECTED", rejectionCode: "ORDER_ALREADY_SERVED" }, "Sipariş zaten servis edilmiş.", "problem"],
    [{ status: "UNKNOWN", reconciliation: "NOT_RECORDED" }, "Sipariş servisi bu komutu henüz kaydetmemiş", "problem"],
    [{ status: "UNKNOWN", reconciliation: null }, "Sipariş A-1042 için sonuç henüz belli değil", "problem"],
  ])("reports the checked result %o", async (command, text, kind) => {
    api.readServeCommand.mockResolvedValue(command);
    const { result } = setup();

    await act(() => result.current.checkServe(anOrder(), ids.command));

    expect(api.readServeCommand).toHaveBeenCalledWith(ids.order, ids.command);
    expect(notify.mock.calls[0][0]).toContain(text);
    expect(notify.mock.calls[0][1]).toBe(kind);
  });
});

describe("table commands", () => {
  it("closes the live session with its version and the trimmed note", async () => {
    api.closeTable.mockResolvedValue({
      type: "CLOSE",
      status: "COMPLETED",
      closure: { endedGuestSessions: 3, reconciliationRequired: true },
    });
    const { result } = setup();

    await act(() => result.current.close(aTable(), "  Hesap kapandı "));

    expect(api.closeTable).toHaveBeenCalledWith(
      ids.table,
      ids.session,
      { expectedVersion: 3, reason: "Hesap kapandı" },
      expect.any(String),
    );
    expect(notify).toHaveBeenCalledWith("Masa 12 kapatıldı, 3 misafir oturumu sona erdi. Masa temizlik bekliyor.");
    expect(notify).toHaveBeenCalledWith(expect.stringContaining("uyuşmazlık"), "problem");
  });

  it("sends no note when none was written", async () => {
    api.closeTable.mockResolvedValue({ type: "CLOSE", status: "IN_PROGRESS", closure: null });
    const { result } = setup();

    await act(() => result.current.close(aTable(), "   "));

    expect(api.closeTable.mock.calls[0][2]).toEqual({ expectedVersion: 3 });
    expect(notify).toHaveBeenCalledWith(expect.stringContaining("kapanış sürüyor"), "problem");
  });

  it("does not close a table without a session", async () => {
    const { result } = setup();
    const outcome = await act(() => result.current.close(aFreeTable(), ""));
    expect(outcome).toMatchObject({ ok: false, problem: { code: "SESSION_NOT_OPEN" } });
    expect(api.closeTable).not.toHaveBeenCalled();
  });

  it("passes the blockers of a refused closure on", async () => {
    api.closeTable.mockRejectedValue(
      new ApiError(409, undefined, { code: "CLOSURE_BLOCKED", commandId: ids.command, blockers: ["UNPAID_BALANCE"] }),
    );
    const { result } = setup();

    const outcome = await act(() => result.current.close(aTable(), ""));

    expect(outcome).toMatchObject({ ok: false, uncertain: false, problem: { blockers: ["UNPAID_BALANCE"] } });
    // The closing window shows the refusal with its reasons; a second message would only repeat it.
    expect(notify).not.toHaveBeenCalled();
  });

  it.each([
    [{ type: "CLEAN", status: "COMPLETED", cleaning: { readyForNewCustomer: true } }, "Masa 12 temizlendi ve yeni müşteriye hazır."],
    [{ type: "CLEAN", status: "COMPLETED", cleaning: { readyForNewCustomer: false } }, "Masa 12 için temizlik kaydedildi"],
  ])("marks a table clean with the table version: %o", async (command, text) => {
    api.markTableCleaned.mockResolvedValue(command);
    const { result } = setup();

    await act(() => result.current.clean(aTable({ operationalStatus: "CLEANING", session: null, version: 8 })));

    expect(api.markTableCleaned).toHaveBeenCalledWith(ids.table, 8, expect.any(String));
    expect(notify.mock.calls[0][0]).toContain(text);
  });

  it.each([
    [{ type: "CLOSE", status: "REJECTED", rejectionCode: "TABLE_SESSION_ACTIVE" }, "Masada hâlâ açık bir oturum var"],
    [{ type: "CLOSE", status: "UNKNOWN", reconciliation: "NOT_RECORDED" }, "Masa servisi bu komutu henüz kaydetmemiş"],
    [{ type: "CLOSE", status: "UNKNOWN", reconciliation: null }, "komutun sonucu henüz belli değil"],
  ])("reports a checked table command %o", async (command, text) => {
    api.readTableCommand.mockResolvedValue(command);
    const { result } = setup();

    await act(() => result.current.checkTableCommand(aTable(), ids.command));

    expect(api.readTableCommand).toHaveBeenCalledWith(ids.table, ids.command);
    expect(notify.mock.calls[0]).toEqual([expect.stringContaining(text), "problem"]);
  });

  it("explains a failed check without treating it as uncertain", async () => {
    api.readTableCommand.mockRejectedValue(new ApiError(503, undefined, { code: "DEPENDENCY_UNAVAILABLE" }));
    const { result } = setup();

    const outcome = await act(() => result.current.checkTableCommand(aTable(), ids.command));

    expect(outcome).toMatchObject({ ok: false, uncertain: false });
    expect(notify).toHaveBeenCalledWith("Bağlı bir servis şu anda yanıt vermiyor. Biraz sonra tekrar deneyin.", "problem");
  });
});
