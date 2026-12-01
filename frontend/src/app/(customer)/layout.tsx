import type { Metadata } from "next";
import type { ReactNode } from "react";

/** Table, cart and order pages are private to the guest at the table: never indexed, never in a sitemap. */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function CustomerLayout({ children }: Readonly<{ children: ReactNode }>) {
  return children;
}
