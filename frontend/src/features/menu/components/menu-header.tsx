"use client";

import Link from "next/link";
import { RestofyLogo } from "@/shared/components/brand/restofy-logo";
import { ThemeToggle } from "@/shared/components/theme/theme-toggle";
import { LanguageSwitch } from "./language-switch";

export function MenuHeader({ homeHref }: Readonly<{ homeHref: string }>) {
  return (
    <header className="border-b border-line bg-canvas">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href={homeHref} className="rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
          <RestofyLogo className="h-8 w-auto sm:h-9" />
        </Link>
        <div className="flex items-center gap-2">
          <LanguageSwitch />
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
