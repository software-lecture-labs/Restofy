import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { TemporaryMenu } from "@/features/order/temporary/temporary-menu";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("order.meta");
  return { title: `${t("menu")} · Restofy` };
}

// TEMPORARY until the Menu feature builds the real customer menu (see features/order/temporary/README.md).
export default function TableMenuPage() {
  return <TemporaryMenu />;
}
