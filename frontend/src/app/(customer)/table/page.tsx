import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { TableEntry } from "@/features/order/temporary/table-entry";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("order.meta");
  return { title: `${t("entry")} · Restofy` };
}

// TEMPORARY until the QR feature provides the customer entry page (see features/order/temporary/README.md).
export default function TablePage() {
  return <TableEntry />;
}
