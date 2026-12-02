import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { useProblemText } from "@/shared/hooks/use-problem-text";
import type { useToast } from "@/shared/hooks/use-toast";
import type { Problem } from "@/shared/lib/api";
import type { QrCode } from "../model/qr-code";
import type { Table } from "../model/table";
import type { QrChanges } from "./use-qr-changes";
import type { QrCodes } from "./use-qr-codes";
import type { useTableChanges } from "./use-table-changes";
import type { TableStore } from "./use-tables";

type Work = "refresh" | "active" | "qr";

/** What can be done with a table where it is shown. */
export type TableActions = Readonly<{
  busy: Work | undefined;
  /** Nothing when the table has no code; left out while it is read or when it could not be. */
  code: QrCode | null | undefined;
  refresh: () => void;
  edit: () => void;
  /** Taking a table into use also makes or switches on its code, so that guests can sit at it. */
  setActive: (active: boolean) => void;
  createQr: () => void;
  previewQr: () => void;
  downloadQr: () => void;
  /** Asks first: the printed code stops working. */
  rotateQr: () => void;
  setQrActive: (active: boolean) => void;
}>;

/** The chairs of a woken table have arrived by then. */
const wakingTime = 1400;

type Options = Readonly<{
  tables: Pick<TableStore, "refresh">;
  codes: Pick<QrCodes, "codeOf" | "refresh">;
  changes: ReturnType<typeof useTableChanges>;
  qr: QrChanges;
  titleOf: (table: Table) => string;
  edit: (table: Table) => void;
  preview: (table: Table, code: QrCode) => void;
  confirmRotate: (table: Table, code: QrCode) => void;
  show: ReturnType<typeof useToast>[1];
}>;

/**
 * Runs the actions of the shown tables and reports how they went. `woken` has just been taken into use; `rotate` renews
 * a code once that is confirmed and `fileOf` names the saved image of a code.
 */
export function useTableActions({ tables, codes, changes, qr, titleOf, edit, preview, confirmRotate, show }: Options) {
  const t = useTranslations("tables.done");
  const qrText = useTranslations("tables.qrDialog");
  const problemText = useProblemText();
  const [working, setWorking] = useState<ReadonlyMap<string, Work>>(new Map());
  const [woken, setWoken] = useState<string | null>(null);

  useEffect(() => {
    if (woken === null) return;
    const timer = setTimeout(() => setWoken(null), wakingTime);
    return () => clearTimeout(timer);
  }, [woken]);

  /** Nothing is said when it went well and there is nothing to say, as for a saved file. */
  async function run(id: string, work: Work, action: () => Promise<Problem | undefined>, done?: string) {
    if (working.has(id)) return;
    setWorking((before) => new Map(before).set(id, work));
    const problem = await action();
    setWorking((before) => new Map([...before].filter(([other]) => other !== id)));
    if (problem) show(problemText(problem), "problem");
    else if (done) show(done);
  }

  const fileOf = ({ number }: Table) => qrText("file", { number: number.replace(/[^\p{L}\p{N}_-]+/gu, "-") });

  const actionsOf = (table: Table): TableActions => {
    const known = codes.codeOf(table.id);
    const code = known === "loading" || known === "unknown" ? undefined : known;
    const withCode = (act: (code: QrCode) => void) => () => {
      if (code) act(code);
    };
    return {
      busy: working.get(table.id),
      code,
      edit: () => edit(table),
      refresh: () =>
        void run(
          table.id,
          "refresh",
          async () => (await Promise.all([tables.refresh(table.id), codes.refresh(table.id)]))[0].problem,
          t("refreshed", { table: titleOf(table) }),
        ),
      setActive: (active) =>
        void run(
          table.id,
          "active",
          async () => {
            const { problem } = await changes.setActive(table, active);
            if (problem || !active) return problem;
            setWoken(table.id);
            if (code === null) return qr.create(table.id);
            if (code?.status === "inactive") return qr.setActive(table.id, code, true);
          },
          t(!active ? "deactivated" : code === null ? "activatedWithQr" : "activated"),
        ),
      createQr: () => void run(table.id, "qr", () => qr.create(table.id), t("qrCreated")),
      previewQr: withCode((code) => preview(table, code)),
      downloadQr: withCode((code) => void run(table.id, "qr", () => qr.download(table.id, code, fileOf(table)))),
      rotateQr: withCode((code) => confirmRotate(table, code)),
      setQrActive: (active) =>
        withCode(
          (code) =>
            void run(table.id, "qr", () => qr.setActive(table.id, code, active), t(active ? "qrOn" : "qrOff")),
        )(),
    };
  };

  const rotate = (table: Table, code: QrCode) =>
    run(table.id, "qr", () => qr.rotate(table.id, code), t("qrRotated"));

  return { actionsOf, woken, rotate, fileOf };
}
