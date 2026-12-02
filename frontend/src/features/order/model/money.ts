/**
 * Amounts arrive as integer minor units (1300 = 13,00 TRY). They are converted here only to be displayed; the
 * conversion never feeds a calculation that is sent back or trusted. The number of minor digits comes from the
 * currency itself, so a currency without minor units is not shown a hundred times too small.
 */
export function formatMinor(minor: number, currency: string, locale: string): string {
  try {
    const format = new Intl.NumberFormat(locale, { style: "currency", currency });
    const digits = format.resolvedOptions().maximumFractionDigits ?? 2;
    return format.format(minor / 10 ** digits);
  } catch {
    // An unknown currency code must not break the whole screen: show the plain number with the code.
    return `${minor / 100} ${currency}`;
  }
}
