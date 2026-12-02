"use client";

import { useTranslations } from "next-intl";
import { useRef } from "react";
import { useFollowedFocus } from "../hooks/use-followed-focus";
import type { KnownQrCode } from "../hooks/use-qr-codes";
import type { TableActions } from "../hooks/use-table-actions";
import type { Table } from "../model/table";
import { drawPlan } from "../model/table-drawing";
import { CardActions } from "./table-actions";
import { TableDrawing } from "./table-drawing";
import { QrState, TableState } from "./table-state";

export type TableItemProps = Readonly<{
  table: Table;
  title: string;
  /** Left out for a person who may not see the codes. */
  code: KnownQrCode | undefined;
  /** Left out for a person who may not change tables. */
  actions: TableActions | undefined;
  /** Has just been taken into use. */
  woken: boolean;
  /** Place on the screen. */
  order: number;
}>;

/** What both views do to a passive table: everything on it turns grey, also the muted parts. */
export const passiveLook =
  "data-[status=passive]:bg-passive data-[status=passive]:[--control-hover:var(--passive-muted)] data-[status=passive]:[--fg-muted:var(--passive-fg)]";

/** How many people fit, as the restaurant entered it. */
export function Capacity({ value }: Readonly<{ value: number | null }>) {
  const t = useTranslations("tables");
  return value ? t("capacity", { count: value }) : t("noCapacity");
}

/** A table as it stands in the room. */
export function TableCard({ table, title, code, actions, woken, order }: TableItemProps) {
  const item = useRef<HTMLLIElement>(null);
  const following = useFollowedFocus(item, table.status === "passive", actions);
  const drawing = drawPlan(table);
  return (
    <li
      ref={item}
      data-table={table.id}
      data-status={table.status}
      className={`relative flex flex-col rounded-[20px] border border-line bg-surface data-[status=occupied]:border-brand data-[status=occupied]:shadow-occupied data-[status=passive]:border-passive-line ${passiveLook} ${woken ? "enter" : ""}`}
    >
      <div className="grid h-[164px] place-items-center px-3 pt-2.5 pb-1">
        <TableDrawing drawing={drawing} status={table.status} order={woken ? 0 : order} />
      </div>
      <div className="grid flex-1 content-start gap-1.5 px-3.5 pt-1.5 pb-3.5">
        <div className="flex flex-wrap justify-between gap-x-2.5 gap-y-1">
          <h2 className="leading-[1.3] font-semibold [overflow-wrap:anywhere]">{title}</h2>
          <p className="text-sm leading-[1.5] text-fg-muted">
            {/* The drawing shows the number to everyone who sees it, when it fits on the table. */}
            {table.name && <span className={drawing.label ? "sr-only" : ""}>{`${table.number}, `}</span>}
            <Capacity value={table.capacity} />
          </p>
        </div>
        <div className="flex flex-wrap justify-between gap-x-2.5 gap-y-1">
          <TableState status={table.status} />
          {code !== undefined && <QrState code={code} />}
        </div>
      </div>
      {following && <CardActions table={table} title={title} actions={following} />}
    </li>
  );
}
