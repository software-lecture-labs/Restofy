import { useCallback, useEffect, useRef, useState } from "react";
import { readQrCode } from "../api/tables-api";
import type { QrCode } from "../model/qr-code";

/** The code of a table, nothing when it has none, or why that is not known. */
export type KnownQrCode = QrCode | null | "loading" | "unknown";

/**
 * Reads the QR codes of the tables on the screen. The table list does not carry them and every one costs a request, so
 * only the shown tables are asked, and each only once until the tables themselves are read again.
 */
export function useQrCodes(
  tableIds: readonly string[],
  { enabled, revision }: Readonly<{ enabled: boolean; revision: number }>,
): { codeOf: (tableId: string) => KnownQrCode; refresh: (tableId: string) => Promise<void> } {
  const [codes, setCodes] = useState<ReadonlyMap<string, QrCode | null | "unknown">>(new Map());
  const asked = useRef(new Map<string, number>());
  const turns = useRef(new Map<string, number>());
  const key = enabled ? tableIds.join(",") : "";

  const ask = useCallback(async (id: string) => {
    const turn = (turns.current.get(id) ?? 0) + 1;
    turns.current.set(id, turn);
    const code = await readQrCode(id).catch(() => "unknown" as const);
    if (turns.current.get(id) === turn) setCodes((known) => new Map(known).set(id, code));
  }, []);

  useEffect(() => {
    for (const id of key.split(",")) {
      if (id === "" || asked.current.get(id) === revision) continue;
      asked.current.set(id, revision);
      void ask(id);
    }
  }, [key, revision, ask]);

  const codeOf = (tableId: string) => {
    const code = codes.get(tableId);
    return code === undefined ? "loading" : code;
  };
  return { codeOf, refresh: async (tableId) => (enabled ? ask(tableId) : undefined) };
}
