import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Table } from "../model/table";
import { useTableForm } from "./use-table-form";

const table: Table = { id: "id-4", number: "4", name: "Balkon", capacity: 4, status: "free", version: 2 };

function form(of: Table | null, save = vi.fn()) {
  const onSaved = vi.fn();
  const { result } = renderHook(() => useTableForm(of, save, onSaved));
  return { result, save, onSaved, submit: () => act(() => result.current.submit()) };
}

describe("useTableForm", () => {
  it("starts with the table, or empty for a new one", () => {
    expect(form(table).result.current.values).toEqual({ number: "4", name: "Balkon", capacity: 4 });
    expect(form(null).result.current.values).toEqual({ number: "", name: "", capacity: null });
  });

  it("saves what was entered without spaces around it", async () => {
    const saved = { ...table, number: "5", version: 3 };
    const { result, save, onSaved, submit } = form(table, vi.fn().mockResolvedValue({ table: saved }));
    act(() => result.current.change({ number: " 5 ", name: "  ", capacity: 8 }));
    await submit();
    expect(save).toHaveBeenCalledWith(table, { number: "5", name: "", capacity: 8 });
    expect(onSaved).toHaveBeenCalledWith(saved);
  });

  it("asks for a number before anything is sent", async () => {
    const { result, save, submit } = form(null);
    act(() => result.current.change({ number: "  " }));
    await submit();
    expect(save).not.toHaveBeenCalled();
    expect(result.current.problem).toEqual({ kind: "numberMissing" });

    act(() => result.current.change({ name: "x" }));
    expect(result.current.problem).not.toBeNull();
    act(() => result.current.change({ number: "1" }));
    expect(result.current.problem).toBeNull();
  });

  it("sends once while it is busy", async () => {
    let answer: (outcome: unknown) => void = () => {};
    const save = vi.fn(() => new Promise<never>((resolve) => (answer = resolve as typeof answer)));
    const { result } = form(table, save);
    act(() => void result.current.submit());
    expect(result.current.busy).toBe(true);
    act(() => void result.current.submit());
    expect(save).toHaveBeenCalledTimes(1);
    await act(async () => answer({ problem: { kind: "offline" } }));
    expect(result.current.busy).toBe(false);
    expect(result.current.problem).toEqual({ kind: "offline" });
  });

  it("keeps what was entered when only the state of the table has changed meanwhile", async () => {
    const now = { ...table, status: "occupied" as const, version: 5 };
    const save = vi.fn().mockResolvedValueOnce({ problem: { kind: "conflict" }, table: now });
    const { result, submit } = form(table, save);
    act(() => result.current.change({ name: "Teras" }));
    await submit();
    expect(result.current.values.name).toBe("Teras");

    save.mockResolvedValueOnce({ table: now });
    await submit();
    expect(save).toHaveBeenLastCalledWith(now, { number: "4", name: "Teras", capacity: 4 });
  });

  it("shows what somebody else has saved meanwhile", async () => {
    const now = { ...table, name: "Salon", capacity: 6, version: 5 };
    const save = vi.fn().mockResolvedValue({ problem: { kind: "conflict" }, table: now });
    const { result, submit } = form(table, save);
    act(() => result.current.change({ name: "Teras" }));
    await submit();
    expect(result.current.values).toEqual({ number: "4", name: "Salon", capacity: 6 });
    expect(result.current.problem).toEqual({ kind: "conflict" });
  });
});
