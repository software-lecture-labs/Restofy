import { render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import tr from "@/shared/lib/i18n/messages/tr.json";
import { WaiterPanel } from "../components/waiter-panel";

/** Renders a waiter screen inside its panel with the real Turkish messages, as the application does. */
export function renderWaiter(ui: ReactElement) {
  return render(
    <NextIntlClientProvider locale="tr" messages={tr} timeZone="Europe/Istanbul">
      <WaiterPanel>{ui}</WaiterPanel>
    </NextIntlClientProvider>,
  );
}
