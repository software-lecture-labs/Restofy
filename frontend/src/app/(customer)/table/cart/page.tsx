import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { CartScreen } from "@/features/order";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("order.meta");
  return { title: `${t("cart")} · Restofy` };
}

export default function CartPage() {
  return <CartScreen />;
}
