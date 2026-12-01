import type { Metadata } from "next";
import { getLocale } from "next-intl/server";
import { LightOnly } from "@/features/menu/components/light-only";

// A table's menu is reached through a private QR session; it must not be indexed or its address shared with crawlers.
export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  return {
    title: locale === "en" ? "Menu · Restofy" : "Menü · Restofy",
    robots: { index: false, follow: false },
  };
}

// Runs while the page is parsed, before anything is painted: the customer menu is light only (see LightOnly). It only
// acts when the page would otherwise be dark, so a light visitor's page is not changed before hydration.
const LIGHT_BEFORE_PAINT =
  'var d=document.documentElement,t=d.dataset.theme;if(t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches)){window.__restofyOriginalTheme=t||"";d.dataset.theme="light";}';

export default function MenuLayout({ children }: LayoutProps<"/menu">) {
  return (
    <>
      <script>{LIGHT_BEFORE_PAINT}</script>
      <LightOnly />
      {children}
    </>
  );
}
