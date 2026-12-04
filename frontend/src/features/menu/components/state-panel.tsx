"use client";

import Link from "next/link";
import type { ReactNode } from "react";

type StatePanelProps = Readonly<{
  title: string;
  text: string;
  role?: "alert" | "status";
  actions?: ReactNode;
}>;

/** A calm, centred message: empty menu, no results, or an error. Never shows technical details. */
export function StatePanel({ title, text, role = "status", actions }: StatePanelProps) {
  return (
    <div role={role} className="mx-auto flex max-w-md flex-col items-center gap-3 px-4 py-16 text-center">
      <h2 className="text-xl font-semibold text-fg">{title}</h2>
      <p className="text-fg-muted">{text}</p>
      {actions && <div className="mt-3 flex flex-wrap justify-center gap-3">{actions}</div>}
    </div>
  );
}

const ACTION_BASE =
  "inline-flex h-11 items-center justify-center rounded-full px-5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

export function PrimaryAction({ children, onClick }: Readonly<{ children: ReactNode; onClick: () => void }>) {
  return (
    <button type="button" onClick={onClick} className={`${ACTION_BASE} bg-brand text-brand-fg hover:bg-brand-hover`}>
      {children}
    </button>
  );
}

export function SecondaryLink({ children, href }: Readonly<{ children: ReactNode; href: string }>) {
  return (
    <Link href={href} className={`${ACTION_BASE} border border-line text-fg hover:border-brand`}>
      {children}
    </Link>
  );
}
