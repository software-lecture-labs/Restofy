import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { OrderDetailScreen } from "@/features/order";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("order.meta");
  return { title: `${t("order")} · Restofy` };
}

async function OrderRoute({ params }: Readonly<{ params: Promise<{ orderId: string }> }>) {
  const { orderId } = await params;
  // A malformed id is not worth a request; the server still decides who may see which order.
  if (!UUID.test(orderId)) notFound();
  return <OrderDetailScreen orderId={orderId} />;
}

export default function OrderPage({ params }: Readonly<PageProps<"/table/orders/[orderId]">>) {
  return (
    <Suspense fallback={null}>
      <OrderRoute params={params} />
    </Suspense>
  );
}
