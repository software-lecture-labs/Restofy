import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { OrdersScreen } from "@/features/order";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("order.meta");
  return { title: `${t("orders")} · Restofy` };
}

export default function OrdersPage() {
  return <OrdersScreen />;
}
