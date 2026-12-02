"use client";

import { useLocale } from "next-intl";
import { formatMinor } from "../model/money";

/** Formats minor-unit amounts for the active language; display only. */
export function useMoney(): (minor: number, currency: string) => string {
  const locale = useLocale();
  return (minor, currency) => formatMinor(minor, currency, locale);
}
