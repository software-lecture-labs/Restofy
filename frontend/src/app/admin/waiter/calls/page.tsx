import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { WaiterCallsScreen } from "@/features/waiter";

/** The panel holds the page back until Auth has confirmed the session, so there is nothing to show instantly. */
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const section = await getTranslations("admin.sections.waiter");
  const pages = await getTranslations("waiter.pages");
  return { title: `${pages("calls")} | ${section("title")} | Restofy` };
}

export default function AdminWaiterCallsPage() {
  return <WaiterCallsScreen />;
}
