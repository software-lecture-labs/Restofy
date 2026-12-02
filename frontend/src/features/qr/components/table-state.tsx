"use client";

import { useTranslations } from "next-intl";
import { LineIcon } from "@/shared/components/ui/line-icon";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { StatusDot, type StatusDotShape } from "@/shared/components/ui/status-dot";
import type { KnownQrCode } from "../hooks/use-qr-codes";
import type { TableStatus } from "../model/table";

export const statusDots: Record<TableStatus, StatusDotShape> = {
  free: "outline",
  occupied: "filled",
  cleaning: "half",
  passive: "dashed",
};

const qrIcon = ["M4 4h6v6H4z", "M14 4h6v6h-6z", "M4 14h6v6H4z", "M14 14h2v2", "M20 14v6h-6"];

/** Says whether the table is free. */
export function TableState({ status, className = "" }: Readonly<{ status: TableStatus; className?: string }>) {
  const t = useTranslations("tables.counts");
  return (
    <span className={`inline-flex items-center gap-[7px] text-sm font-semibold whitespace-nowrap ${className}`}>
      <StatusDot shape={statusDots[status]} />
      {t(status)}
    </span>
  );
}

/** Says whether the table has a working QR code. */
export function QrState({ code, className = "" }: Readonly<{ code: KnownQrCode; className?: string }>) {
  const t = useTranslations("tables.qr");
  const state = code === null ? "none" : typeof code === "string" ? code : code.status;
  if (state === "loading") {
    return (
      <span className={`inline-flex items-center ${className}`}>
        <Skeleton className="h-[21px] w-20 rounded-md" />
        <span className="sr-only">{t("loading")}</span>
      </span>
    );
  }
  const working = state === "active";
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-sm whitespace-nowrap ${working ? "text-fg" : "text-fg-muted"} ${className}`}
    >
      <LineIcon paths={qrIcon} className={`size-[17px] shrink-0 ${working ? "text-brand-text" : ""}`} />
      {t(state)}
    </span>
  );
}
