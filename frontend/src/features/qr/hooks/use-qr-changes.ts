import { useMemo } from "react";
import { problemOf, type Problem } from "@/shared/lib/api";
import { saveFile } from "@/shared/lib/browser/save-file";
import { createQrCode, readQrImage, rotateQrCode, setQrCodeActive } from "../api/tables-api";
import type { QrCode } from "../model/qr-code";
import type { QrCodes } from "./use-qr-codes";
import { readAgainAfter } from "./use-table-changes";
import type { TableStore } from "./use-tables";

type Sources = Readonly<{ codes: Pick<QrCodes, "put" | "refresh">; tables: Pick<TableStore, "refresh"> }>;

/**
 * Changes the QR codes of tables and reads their images. A code is shown as the service answered and nothing is sent
 * twice: when the answer is missing or refused, the code and its table are read again instead.
 */
export function qrChanges({ codes, tables }: Sources) {
  async function attempt(tableId: string, work: () => Promise<void>): Promise<Problem | undefined> {
    try {
      await work();
      return undefined;
    } catch (error) {
      const problem = problemOf(error);
      if (readAgainAfter.includes(problem.kind)) await Promise.all([codes.refresh(tableId), tables.refresh(tableId)]);
      return problem;
    }
  }
  const change = (tableId: string, send: () => Promise<QrCode>) =>
    attempt(tableId, async () => codes.put(tableId, await send()));

  return {
    create: (tableId: string) => change(tableId, () => createQrCode(tableId)),
    rotate: (tableId: string, code: QrCode) => change(tableId, () => rotateQrCode(tableId, code)),
    setActive: (tableId: string, code: QrCode, active: boolean) =>
      change(tableId, () => setQrCodeActive(tableId, code, active)),
    readImage: async (tableId: string, code: QrCode): Promise<Readonly<{ file: Blob } | { problem: Problem }>> => {
      const reading = readQrImage(tableId, code, "image");
      const problem = await attempt(tableId, async () => {
        await reading;
      });
      return problem ? { problem } : { file: await reading };
    },
    download: (tableId: string, code: QrCode, name: string) =>
      attempt(tableId, async () => saveFile(await readQrImage(tableId, code, "download"), name)),
  };
}

export type QrChanges = ReturnType<typeof qrChanges>;

export function useQrChanges({ codes, tables }: Sources): QrChanges {
  const { put, refresh } = codes;
  const { refresh: refreshTable } = tables;
  return useMemo(
    () => qrChanges({ codes: { put, refresh }, tables: { refresh: refreshTable } }),
    [put, refresh, refreshTable],
  );
}
