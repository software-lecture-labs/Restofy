"use client";

import { useRef } from "react";
import { useFollowedFocus } from "../hooks/use-followed-focus";
import type { TableStatus } from "../model/table";
import { RowActions } from "./table-actions";
import { Capacity, passiveLook, type TableItemProps } from "./table-card";
import { QrState, TableState } from "./table-state";

const badges: Record<TableStatus, string> = {
  free: "border-fg-muted",
  occupied: "border-brand-text bg-brand text-brand-fg",
  cleaning: "border-fg-muted badge-cleaning",
  passive: "border-dashed border-fg-muted",
};
const columns =
  "grid-cols-[72px_minmax(0,1fr)_110px_120px] max-[700px]:grid-cols-[60px_minmax(0,1fr)_auto]";
const columnsWithActions =
  "grid-cols-[72px_minmax(0,1fr)_110px_120px_44px_220px] max-[1180px]:grid-cols-[72px_minmax(0,1fr)_auto_auto] max-[700px]:grid-cols-[60px_minmax(0,1fr)_auto]";
/** A longer number gets smaller type to fit its badge. */
const shortNumber = 4;

/** A table as a line of a list. */
export function TableRow({ table, title, code, actions }: TableItemProps) {
  const item = useRef<HTMLLIElement>(null);
  const following = useFollowedFocus(item, table.status === "passive", actions);
  const type = table.number.length > shortNumber ? "text-[13px]" : "text-lg";
  // The switch stands next to the name on a phone; a passive table has none.
  const wideName = !actions || table.status === "passive";
  return (
    <li
      ref={item}
      data-table={table.id}
      data-status={table.status}
      className={`relative grid items-center gap-3.5 border-b border-line px-3 py-2 first:rounded-t-[19px] last:rounded-b-[19px] last:border-b-0 max-[700px]:gap-x-3 max-[700px]:gap-y-1.5 max-[700px]:py-2.5 ${actions ? columnsWithActions : columns} ${passiveLook}`}
    >
      {/* Without a name the title already says the number. */}
      <span
        aria-hidden={table.name === "" || undefined}
        title={table.number}
        data-badge=""
        className={`grid h-12 place-items-center overflow-hidden rounded-xl border-2 px-1 font-bold whitespace-nowrap ${type} ${badges[table.status]}`}
      >
        {table.number}
      </span>
      <div className={wideName ? "max-[700px]:col-span-2" : ""}>
        <h2 className="leading-[1.3] font-semibold [overflow-wrap:anywhere]">{title}</h2>
        <p className="text-sm text-fg-muted">
          <Capacity value={table.capacity} />
        </p>
      </div>
      <TableState
        status={table.status}
        className={`max-[700px]:col-start-2 ${actions ? "max-[1180px]:col-start-3 max-[1180px]:row-start-1 max-[700px]:row-start-2" : ""}`}
      />
      {code !== undefined && (
        <QrState
          code={code}
          className={`max-[700px]:col-start-3 ${actions ? "max-[1180px]:col-start-2 max-[1180px]:row-start-2" : ""}`}
        />
      )}
      {following && <RowActions table={table} title={title} actions={following} />}
    </li>
  );
}
