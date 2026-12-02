import { useCallback, useEffect, useRef, useState } from "react";
import { readQrCode } from "../api/tables-api";
import type { QrCode } from "../model/qr-code";

/** The code of a table, nothing when it has none, or why that is not known. */
export type KnownQrCode = QrCode | null | "loading" | "unknown";

export type QrCodes = Readonly<{
  codeOf: (tableId: string) => KnownQrCode;
  /** Says whether the code could be read; there is nothing to read for a person who may not see the codes. */
  refresh: (tableId: string) => Promise<boolean>;
  /** Shows the code the service answered a change with; a reading still on its way is ignored. */
  put: (tableId: string, code: QrCode | null) => void;
}>;

/**
 * Reads the QR codes of the tables on the screen. The table list does not carry them and every one costs a request, so
 * only the shown tables are asked, and each only once until the tables themselves are read again.
 */
export function useQrCodes(
  tableIds: readonly string[],
  { enabled, revision }: Readonly<{ enabled: boolean; revision: number }>,
): QrCodes {
  const [codes, setCodes] = useState<ReadonlyMap<string, QrCode | null | "unknown">>(new Map());
  const asked = useRef(new Map<string, number>());
  const turns = useRef(new Map<string, number>());
  const key = enabled ? tableIds.join(",") : "";

  const ask = useCallback(async (id: string) => {
    const turn = (turns.current.get(id) ?? 0) + 1;
    turns.current.set(id, turn);
    const code = await readQrCode(id).catch(() => "unknown" as const);
    if (turns.current.get(id) === turn) setCodes((known) => new Map(known).set(id, code));
    return code !== "unknown";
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
  const put = (tableId: string, code: QrCode | null) => {
    turns.current.set(tableId, (turns.current.get(tableId) ?? 0) + 1);
    setCodes((known) => new Map(known).set(tableId, code));
  };
  return { codeOf, refresh: async (tableId) => (enabled ? ask(tableId) : true), put };
}
