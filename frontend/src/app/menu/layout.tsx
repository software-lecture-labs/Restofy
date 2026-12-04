import type { Metadata } from "next";
import { getLocale } from "next-intl/server";
import { LightOnlyLayout } from "@/shared/components/theme/light-only-layout";

// A table's menu is reached through a private QR session; it must not be indexed or its address shared with crawlers.
export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  return {
    title: locale === "en" ? "Menu · Restofy" : "Menü · Restofy",
    robots: { index: false, follow: false },
  };
}

export default function MenuLayout({ children }: LayoutProps<"/menu">) {
  return <LightOnlyLayout>{children}</LightOnlyLayout>;
}
