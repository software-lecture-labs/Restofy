import { useEffect, useRef, useState } from "react";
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
): (tableId: string) => KnownQrCode {
  const [codes, setCodes] = useState<ReadonlyMap<string, QrCode | null | "unknown">>(new Map());
  const asked = useRef(new Map<string, number>());
  const key = enabled ? tableIds.join(",") : "";

  useEffect(() => {
    for (const id of key.split(",")) {
      if (id === "" || asked.current.get(id) === revision) continue;
      asked.current.set(id, revision);
      void readQrCode(id)
        .catch(() => "unknown" as const)
        .then((code) => {
          if (asked.current.get(id) !== revision) return;
          setCodes((known) => new Map(known).set(id, code));
        });
    }
  }, [key, revision]);

  return (tableId) => {
    const code = codes.get(tableId);
    return code === undefined ? "loading" : code;
  };
}
