"use client";

import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { useStaffRole } from "@/features/auth";
import { EmptyState } from "@/shared/components/ui/empty-state";
import { SegmentedControl } from "@/shared/components/ui/segmented-control";
import { Toast } from "@/shared/components/ui/toast";
import { useToast } from "@/shared/hooks/use-toast";
import { useKitchenCommands } from "../hooks/use-kitchen-commands";
import { ClosedProducts } from "./closed-products";
import { KitchenProvider, type KitchenTools } from "./kitchen-context";
import { OrderBoard } from "./order-board";

type View = "orders" | "products";

/**
 * The kitchen screen: the order queue and the closed products. The kitchen staff prepare orders, handle cancellations
 * and close or reopen products; an administrator only reads. Waiters are not let in, as the Kitchen service would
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
            { value: "products", label: t("views.products") },
          ]}
          className="self-start *:whitespace-nowrap max-sm:w-full"
        />

        {!canAct && (
          <p className="rounded-2xl border border-line bg-surface-muted px-4 py-3 text-fg-muted">{t("readOnly")}</p>
        )}
        {commands.waitSeconds > 0 && (
          <output className="block rounded-2xl border border-danger px-4 py-3">
            {t("problems.waitCommands", { seconds: commands.waitSeconds })}
          </output>
        )}

        {view === "orders" ? <OrderBoard /> : <ClosedProducts />}
      </div>
      <Toast message={message} />
    </KitchenProvider>
  );
}
