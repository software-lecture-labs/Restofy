"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useRef } from "react";
import { ActionButton } from "@/shared/components/ui/action-button";
import { LineIcon } from "@/shared/components/ui/line-icon";
import { useStage } from "../hooks/use-stage";
import { useTableForm, type SaveTable } from "../hooks/use-table-form";
import { largestCapacity, type Table } from "../model/table";
import { drawTable, maxDrawnSeats } from "../model/table-drawing";
import { stageBox, stageScale } from "../model/table-stage";
import { DrawnTable, viewBoxOf } from "./table-drawing";
import { TableForm } from "./table-form";

const icons = { add: ["M12 5v14", "M5 12h14"], remove: ["M5 12h14"] };
const stepButton = "min-h-[52px]! min-w-0 max-[700px]:flex-1 max-[700px]:px-1!";

type TableStageProps = Readonly<{
  /** Nothing for a new one. */
  table: Table | null;
  title: string;
  moves: boolean;
  save: SaveTable;
  onSaved: (table: Table) => void;
  onCancel: () => void;
}>;

/** Creates or edits a table by the table itself: its chairs are its capacity. */
export function TableStage({ table, title, moves, save, onSaved, onCancel }: TableStageProps) {
  const t = useTranslations("tables.stage");
  const formText = useTranslations("tables.form");
  const form = useTableForm(table, save, onSaved);
  const { values, busy, change } = form;
  const capacity = useRef<HTMLInputElement>(null);
  const capacityError = useId();
  const count = values.capacity ?? 0;
  const stage = useStage(count, moves);
  const drawing = drawTable(values.number.trim(), stage.seats, stage.length, stageScale, {
    occupied: table?.status === "occupied",
  });
  const setCount = (next: number) => change({ capacity: next || null });

  useEffect(() => {
    if (busy) return;
    const leave = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.isComposing) onCancel();
    };
    document.addEventListener("keydown", leave);
    return () => document.removeEventListener("keydown", leave);
  }, [busy, onCancel]);

  return (
    <section data-stage="" className="@container">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 @min-[900px]:grid-cols-[minmax(0,1fr)_300px] @min-[900px]:items-start @min-[900px]:gap-6">
        <div className="grid h-[clamp(340px,calc(100vh-290px),600px)] grid-rows-[minmax(0,1fr)_auto_auto] rounded-[20px] border border-line bg-canvas max-[700px]:h-[360px]">
          <svg
            aria-hidden="true"
            className="table-drawing h-full min-h-0 w-full p-3"
            data-status={table?.status ?? "free"}
            data-scale={stageScale}
            viewBox={viewBoxOf(stageBox(stage.length))}
          >
            <DrawnTable drawing={drawing} />
          </svg>
          <div
            data-step=""
            className="flex items-start justify-center gap-2.5 px-3 pb-3.5 max-[700px]:gap-2"
          >
            <ActionButton
              aria-label={t("removeSeat")}
              disabled={count === 0}
              onClick={() => setCount(count - 1)}
              className={stepButton}
            >
              <LineIcon paths={icons.remove} className="size-5 shrink-0" />
              <span className="max-[360px]:hidden">{t("remove")}</span>
            </ActionButton>
            <div className="w-24 text-center max-[700px]:w-[72px]">
              <input
                ref={capacity}
                aria-label={t("seats")}
                aria-invalid={form.capacityInvalid}
                aria-describedby={form.capacityInvalid ? capacityError : undefined}
                value={form.capacityText}
                onChange={({ target }) => form.typeCapacity(target.value)}
                placeholder="0"
                inputMode="numeric"
                autoComplete="off"
                className="h-[52px] w-[84px] rounded-[14px] border border-line bg-surface text-center text-2xl font-bold text-fg tabular-nums caret-brand-text focus:outline-2 focus:outline-brand-text aria-invalid:border-danger max-[700px]:w-[72px]"
              />
              <span aria-live="polite" className="mt-0.5 block text-[13px] text-fg-muted">
                {count > 0 && <span className="sr-only">{`${count} `}</span>}
                {t("seatWord", { count })}
              </span>
            </div>
            <ActionButton
              aria-label={t("addSeat")}
              disabled={count >= largestCapacity}
              onClick={() => setCount(count + 1)}
              className={stepButton}
            >
              <LineIcon paths={icons.add} className="size-5 shrink-0" />
              <span className="max-[700px]:hidden">{t("addSeat")}</span>
              <span className="max-[360px]:hidden min-[700.02px]:hidden">{t("add")}</span>
            </ActionButton>
          </div>
          {form.capacityInvalid && (
            <p id={capacityError} className="-mt-1 px-3 pb-3 text-center text-sm text-danger">
              {formText("capacityInvalid", { largest: largestCapacity })}
            </p>
          )}
        </div>
        <div data-form="">
          <h2
            tabIndex={-1}
            className="mb-[18px] text-[22px] leading-tight font-semibold tracking-[-0.015em] text-balance [overflow-wrap:anywhere] outline-none"
          >
            {title}
          </h2>
          <TableForm
            form={form}
            isNew={!table}
            onCancel={onCancel}
            capacityField={capacity}
            fieldClassName="mb-3.5"
            buttonsClassName="mt-5"
          >
            {count > maxDrawnSeats && (
              <p className="-mt-1.5 mb-3.5 text-sm text-fg-muted">{t("drawn", { drawn: maxDrawnSeats, count })}</p>
            )}
          </TableForm>
        </div>
      </div>
    </section>
  );
}
