import type { ReactElement } from "react";
import { render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import tr from "@/shared/lib/i18n/messages/tr.json";

/** Renders a component with the real Turkish messages, using the test runner's time zone by default. */
export function renderWithIntl(
  ui: ReactElement,
  { timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone }: { timeZone?: string } = {},
) {
  return render(
    <NextIntlClientProvider locale="tr" messages={tr} timeZone={timeZone}>
      {ui}
    </NextIntlClientProvider>,
  );
}
