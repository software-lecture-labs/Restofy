"use client";

import { useTimeZone, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { useStaffRole } from "@/features/auth";
import { EmptyState } from "@/shared/components/ui/empty-state";
import { SegmentedControl } from "@/shared/components/ui/segmented-control";
import { Toast } from "@/shared/components/ui/toast";
import { useToast } from "@/shared/hooks/use-toast";
import { useKitchenCommands } from "../hooks/use-kitchen-commands";
import { DailyReport } from "./daily-report";
import { PendingCancellations } from "./pending-cancellations";
import { ProductCatalog } from "./product-catalog";
import { WasteManagement } from "./waste-management";
import { KitchenProvider, type KitchenTools } from "./kitchen-context";
import { OrderBoard } from "./order-board";

type View = "orders" | "cancellations" | "products" | "waste" | "report";

/**
 * The kitchen screen: orders, cancellations, products, waste and reports. Kitchen staff perform commands;
 * an administrator only reads. Waiters are not let in, as the Kitchen service would
 * refuse them anyway. None of this protects anything: the service checks every request itself.
 */
export function KitchenScreen() {
  const t = useTranslations("kitchen");
  const role = useStaffRole();
  if (role !== "KITCHEN" && role !== "ADMIN") return <EmptyState text={t("notAllowed")} />;
  return <KitchenBoard canAct={role === "KITCHEN"} />;
}

function KitchenBoard({ canAct }: Readonly<{ canAct: boolean }>) {
  const t = useTranslations("kitchen");
  const [view, setView] = useState<View>("orders");
  const defaultZone = useTimeZone() ?? "Europe/Istanbul";
  const [reportZone, setReportZone] = useState(defaultZone);
  const [message, show] = useToast();
  const commands = useKitchenCommands();
  const tools = useMemo<KitchenTools>(() => ({ canAct, commands, notify: show }), [canAct, commands, show]);

  return (
    <KitchenProvider value={tools}>
      <div className="flex flex-col gap-5">
        <SegmentedControl
          label={t("views.label")}
          value={view}
          onChange={setView}
          options={[
            { value: "orders", label: t("views.orders") },
            { value: "cancellations", label: t("views.cancellations") },
            { value: "products", label: t("views.products") },
            { value: "waste", label: t("views.waste") },
            { value: "report", label: t("views.report") },
          ]}
          className="self-start *:whitespace-nowrap max-sm:w-full max-sm:flex-wrap"
        />

        {!canAct && (
          <p className="rounded-2xl border border-line bg-surface-muted px-4 py-3 text-fg-muted">{t("readOnly")}</p>
        )}
        {commands.waitSeconds > 0 && (
          <output className="block rounded-2xl border border-danger px-4 py-3">
            {t("problems.waitCommands", { seconds: commands.waitSeconds })}
          </output>
        )}

        {view === "orders" && <OrderBoard />}
        {view === "cancellations" && <PendingCancellations />}
        {view === "products" && <ProductCatalog />}
        {view === "waste" && <WasteManagement timeZone={reportZone} />}
        {view === "report" && <DailyReport timeZone={reportZone} onTimeZoneChange={setReportZone} />}
      </div>
      <Toast message={message} />
    </KitchenProvider>
  );
}
