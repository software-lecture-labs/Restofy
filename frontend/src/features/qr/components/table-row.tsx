"use client";

import type { TableStatus } from "../model/table";
import { Capacity, passiveLook, type TableItemProps } from "./table-card";
import { QrState, TableState } from "./table-state";

const badges: Record<TableStatus, string> = {
  free: "border-fg-muted",
  occupied: "border-brand-text bg-brand text-brand-fg",
  cleaning: "border-fg-muted badge-cleaning",
  passive: "border-dashed border-fg-muted",
};
/** A longer number gets smaller type to fit its badge. */
const shortNumber = 4;

/** A table as a line of a list. */
export function TableRow({ table, title, code }: TableItemProps) {
  const type = table.number.length > shortNumber ? "text-[13px]" : "text-lg";
  return (
    <li
      data-status={table.status}
      className={`grid grid-cols-[72px_minmax(0,1fr)_110px_120px] items-center gap-3.5 border-b border-line px-3 py-2 first:rounded-t-[19px] last:rounded-b-[19px] last:border-b-0 max-[700px]:grid-cols-[60px_minmax(0,1fr)_auto] max-[700px]:gap-x-3 max-[700px]:gap-y-1.5 max-[700px]:py-2.5 ${passiveLook}`}
    >
      {/* Without a name the title already says the number. */}
      <span
        aria-hidden={table.name === "" || undefined}
        title={table.number}
        className={`grid h-12 place-items-center overflow-hidden rounded-xl border-2 px-1 font-bold whitespace-nowrap ${type} ${badges[table.status]}`}
      >
        {table.number}
      </span>
      <div className="max-[700px]:col-span-2">
        <h2 className="leading-[1.3] font-semibold [overflow-wrap:anywhere]">{title}</h2>
        <p className="text-sm text-fg-muted">
          <Capacity value={table.capacity} />
        </p>
      </div>
      <TableState status={table.status} className="max-[700px]:col-start-2" />
      {code !== undefined && <QrState code={code} className="max-[700px]:col-start-3" />}
    </li>
  );
}
