import type { ReactNode } from "react";

/** Says that there is nothing to show; the children offer the next step. */
export function EmptyState({ text, children }: Readonly<{ text: string; children?: ReactNode }>) {
  return (
    <div className="flex flex-col items-center gap-3.5 rounded-[20px] border border-dashed border-line px-5 py-10 text-center">
      <p className="text-fg-muted">{text}</p>
      {children}
    </div>
  );
}
