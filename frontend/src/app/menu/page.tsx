import type { Metadata } from "next";
import { getLocale } from "next-intl/server";
import { QrEntryScreen } from "@/features/menu/components/qr-entry-screen";

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: (await getLocale()) === "en" ? "Open menu · Restofy" : "Menüyü aç · Restofy",
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

export default function QrEntryPage() {
  return <QrEntryScreen />;
}
