import type { ReactElement, ReactNode } from "react";
import { render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import tr from "@/shared/lib/i18n/messages/tr.json";

/** Renders a menu component in the given language (the menu's own texts are read by useMenuText). */
export function renderMenu(ui: ReactElement, locale: "tr" | "en" = "tr") {
  return render(ui, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <NextIntlClientProvider locale={locale} messages={tr} timeZone="Europe/Istanbul">
        {children}
      </NextIntlClientProvider>
    ),
  });
}
