import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { CustomerRouteScope } from "@/features/order";

/** Table, cart and order pages are private to the guest at the table: never indexed, never in a sitemap. */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function CustomerLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <Suspense>
      <CustomerRouteScope>{children}</CustomerRouteScope>
    </Suspense>
  );
}
