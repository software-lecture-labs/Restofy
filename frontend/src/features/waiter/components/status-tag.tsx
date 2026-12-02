import type { ReactNode } from "react";
import "../styles/waiter.css";

export type Tone = "free" | "busy" | "call" | "ready" | "clean" | "danger" | "info";

/** A short state in words on a coloured ground. The words carry the meaning; the colour only helps to find it. */
export function StatusTag({ tone, children }: Readonly<{ tone: Tone; children: ReactNode }>) {
  return (
    <span
      className={`w-tone-${tone} inline-flex min-h-6 items-center gap-1.5 rounded-full px-2.5 text-[0.8125rem] leading-tight font-bold whitespace-nowrap`}
    >
      {children}
    </span>
  );
}
