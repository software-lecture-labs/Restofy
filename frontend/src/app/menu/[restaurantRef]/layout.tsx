import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";
import type { Locale } from "@/shared/lib/i18n/config";
import { MENU_NAMESPACE, menuMessages } from "@/features/menu";

// A table's menu is reached through a private QR session; it must not be indexed or its address shared with crawlers.
export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  return {
    title: locale === "en" ? "Menu · Restofy" : "Menü · Restofy",
    robots: { index: false, follow: false },
  };
}

/** Adds the customer menu texts to the page's messages; the platform's own message files are left as they are. */
export default async function MenuLayout({ children }: LayoutProps<"/menu/[restaurantRef]">) {
  const [locale, messages] = await Promise.all([getLocale(), getMessages()]);
  const menuTexts = menuMessages[locale as Locale] ?? menuMessages.tr;

  // The platform's message type does not know this namespace, which is added here for the menu only.
  const merged = { ...messages, [MENU_NAMESPACE]: menuTexts };

  return <NextIntlClientProvider messages={merged}>{children}</NextIntlClientProvider>;
}
