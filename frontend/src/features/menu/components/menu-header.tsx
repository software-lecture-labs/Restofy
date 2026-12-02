"use client";

import Link from "next/link";
import { CustomerOrderLinks } from "@/features/order";
import { RestofyLogo } from "@/shared/components/brand/restofy-logo";
import { LanguageSwitch } from "@/shared/components/i18n/language-switch";

export function MenuHeader({ restaurantRef }: Readonly<{ restaurantRef: string }>) {
  return (
    <header className="border-b border-line bg-canvas">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
        <Link href={`/menu/${encodeURIComponent(restaurantRef)}`} className="rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
          <RestofyLogo className="h-8 w-auto sm:h-9" />
        </Link>
        <LanguageSwitch className="sm:ms-auto" />
        <div className="w-full sm:w-auto">
          <CustomerOrderLinks restaurantRef={restaurantRef} />
        </div>
      </div>
    </header>
  );
}
