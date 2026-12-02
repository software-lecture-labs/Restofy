"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { ActionButton } from "@/shared/components/ui/action-button";
import { EmptyState } from "@/shared/components/ui/empty-state";
import { ProblemNotice } from "@/shared/components/ui/problem-notice";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { readDailyReport } from "../api/kitchen-api";
import { useKitchenResource } from "../hooks/use-kitchen-resource";

export function DailyReport({ timeZone, onTimeZoneChange }: Readonly<{
  timeZone: string;
  onTimeZoneChange: (zone: string) => void;
}>) {
  const t = useTranslations("kitchen.report");
  const format = useFormatter();
  const [date, setDate] = useState(() => new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date()));
  const [zone, setZone] = useState(timeZone);
  const [chosen, setChosen] = useState({ date, zone: timeZone });
  const report = useKitchenResource(`${chosen.date}:${chosen.zone}`, () => readDailyReport(chosen.date, chosen.zone));
  const data = report.value;

  return <section className="flex flex-col gap-4" aria-label={t("title")}>
    <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
      event.preventDefault();
      const requestedZone = zone.trim();
      setChosen({ date, zone: requestedZone });
      try {
        const supportedZone = new Intl.DateTimeFormat("en", { timeZone: requestedZone }).resolvedOptions().timeZone;
        onTimeZoneChange(supportedZone);
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        // The report can still show the API's error for an invalid zone.
      }
    }}>
      <label className="text-sm font-semibold">{t("date")}<input required type="date" value={date} onChange={(event) => setDate(event.target.value)} className="mt-1 block h-11 rounded-xl border border-line bg-surface px-3 text-base text-fg focus:outline-2 focus:outline-brand-text" /></label>
      <label className="text-sm font-semibold">{t("zone")}<input required value={zone} onChange={(event) => setZone(event.target.value)} className="mt-1 block h-11 rounded-xl border border-line bg-surface px-3 text-base text-fg focus:outline-2 focus:outline-brand-text" /></label>
      <ActionButton type="submit" look="primary">{t("show")}</ActionButton>
      <ActionButton onClick={() => void report.reload()}>{t("refresh")}</ActionButton>
    </form>
    <p className="text-sm text-fg-muted">{t("zoneHint")}</p>
    {report.problem && <ProblemNotice problem={report.problem} onRetry={() => void report.reload()} />}
    {!data && !report.problem && <Skeleton className="h-36 rounded-2xl" />}
    {data && <>
      <p className="text-sm text-fg-muted">{t(data.dayComplete ? "complete" : "inProgress")}</p>
      {data.orders.received === 0 && data.waste.recordCount === 0 && <EmptyState text={t("empty")} />}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {(["received", "waiting", "preparing", "ready", "cancelled"] as const).map((key) => <div key={key} className="rounded-2xl border border-line bg-surface p-4"><h2 className="text-sm text-fg-muted">{t(`metrics.${key}`)}</h2><p className="mt-1 text-3xl font-semibold">{format.number(key === "received" ? data.orders.received : data.orders.currentStatusOfReceived[key])}</p></div>)}
        <div className="rounded-2xl border border-line bg-surface p-4"><h2 className="text-sm text-fg-muted">{t("metrics.waste")}</h2><p className="mt-1 text-3xl font-semibold">{format.number(data.waste.totalQuantity)}</p></div>
      </div>
      <div className="rounded-2xl border border-line bg-surface p-4"><h2 className="font-semibold">{t("transitions")}</h2><p className="mt-2 text-sm text-fg-muted">{t("becameReady", { count: data.orders.duringDay.becameReady })} · {t("cancelledDuring", { count: data.orders.duringDay.cancelled })}</p></div>
      <div className="rounded-2xl border border-line bg-surface p-4"><h2 className="font-semibold">{t("wasteReasons")}</h2><ul className="mt-2 space-y-1">{data.waste.byReason.map((item) => <li key={item.reasonCode} className="flex justify-between gap-3"><span>{t(`reasons.${item.reasonCode}`)}</span><span>{format.number(item.quantity)}</span></li>)}</ul></div>
    </>}
  </section>;
}
