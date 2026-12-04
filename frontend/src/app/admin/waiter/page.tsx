import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { WaiterTablesScreen } from "@/features/waiter";

/** The panel holds the page back until Auth has confirmed the session, so there is nothing to show instantly. */
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin.sections.waiter");
  return { title: `${t("title")} | Restofy` };
}

export default function AdminWaiterPage() {
  return <WaiterTablesScreen />;
}
