/** TEMPORARY (see README.md). The public menu gives prices in major units (13.00); shown as-is, never calculated with. */
export function formatMoney(amount: number, currency: string, locale: string): string {
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency }).format(amount);
  } catch {
    return `${amount} ${currency}`;
  }
}
