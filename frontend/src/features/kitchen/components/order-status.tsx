import { useTranslations } from "next-intl";
import { StatusDot, type StatusDotShape } from "@/shared/components/ui/status-dot";
import type { KitchenOrderStatus } from "../model/types";

/** Each state has its own shape, so that it is told apart without its colour; the text names it. */
const shapes: Readonly<Record<KitchenOrderStatus, StatusDotShape>> = {
  WAITING: "outline",
  PREPARING: "half",
  READY: "filled",
  CANCELLED: "dashed",
};

export function OrderStatus({ status }: Readonly<{ status: KitchenOrderStatus }>) {
  const t = useTranslations("kitchen.status");
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-line px-2.5 py-1 text-sm font-semibold">
      <StatusDot shape={shapes[status]} />
      {t(status)}
    </span>
  );
}
