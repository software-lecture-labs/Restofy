"use client";

import { createTranslator, useLocale } from "next-intl";
import type { MenuTextKey } from "./messages";
import { menuMessages } from "./messages";

type Values = Record<string, string | number>;

export function useMenuText(): (key: MenuTextKey, values?: Values) => string {
  const locale = useLocale();
  const messages = locale === "en" ? menuMessages.en : menuMessages.tr;
  return createTranslator({ locale, messages });
}
