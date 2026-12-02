"use client";

import { useId, useRef, type ReactNode } from "react";
import { useDisclosure } from "@/shared/hooks/use-disclosure";
import { LineIcon } from "./line-icon";

type PopoverProps = Readonly<{
  label: string;
  icon: readonly string[];
  children: ReactNode;
  className?: string;
}>;

/** A few settings behind an icon. */
export function Popover({ label, icon, children, className = "" }: PopoverProps) {
  const id = useId();
  const container = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useDisclosure(container, button);
  return (
    <div ref={container} className={`relative ${className}`}>
      <button
        ref={button}
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
        className="grid size-11 place-items-center rounded-[14px] border border-line bg-surface text-fg-muted transition-colors hover:border-brand hover:text-brand-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text"
      >
        <LineIcon paths={icon} className="size-5" />
      </button>
      {open && (
        <div
          id={id}
          className="absolute end-0 top-[52px] z-10 w-[300px] max-w-[calc(100vw-64px)] rounded-[18px] border border-line bg-surface px-4 py-3.5 shadow-panel"
        >
          {children}
        </div>
      )}
    </div>
  );
}
