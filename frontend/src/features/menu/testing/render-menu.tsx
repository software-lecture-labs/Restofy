import type { ReactElement, ReactNode } from "react";
import { render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import tr from "@/shared/lib/i18n/messages/tr.json";
import { MENU_NAMESPACE, menuMessages } from "../i18n/messages";

/** Renders a menu component with the platform's messages plus the menu's own, in the given language. */
export function renderMenu(ui: ReactElement, locale: "tr" | "en" = "tr") {
  const messages = { ...tr, [MENU_NAMESPACE]: menuMessages[locale] };
  return render(ui, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <NextIntlClientProvider locale={locale} messages={messages} timeZone="Europe/Istanbul">
        {children}
      </NextIntlClientProvider>
    ),
  });
}
