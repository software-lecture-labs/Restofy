"use client";

import { useId, useRef } from "react";
import { useDisclosure } from "@/shared/hooks/use-disclosure";
import { IconButton } from "./icon-button";
import { LineIcon } from "./line-icon";

const more = ["M12 5.5v.01", "M12 12v.01", "M12 18.5v.01"];

export type MenuItem = Readonly<{
  key: string;
  label: string;
  icon: readonly string[];
  onSelect: () => void;
  /** Why the action is not possible at the moment. */
  unavailable?: string;
  /** An action that cannot be taken back. */
  danger?: boolean;
}>;

type ActionMenuProps = Readonly<{
  label: string;
  title: string;
  items: readonly MenuItem[];
  className?: string;
  /** Places the menu in the nearest positioned element around it. */
  menuClassName?: string;
}>;

/** Further actions behind one button. */
export function ActionMenu({ label, title, items, className = "", menuClassName = "" }: ActionMenuProps) {
  const id = useId();
  const container = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useDisclosure(container, button);
  const select = (item: MenuItem) => {
    setOpen(false);
    button.current?.focus();
    item.onSelect();
  };
  return (
    <div ref={container} className={className}>
      <IconButton
        ref={button}
        icon={more}
        strokeWidth={3}
        label={label}
        title={title}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
      />
      {open && (
        <ul
          id={id}
          className={`absolute z-5 w-[220px] max-w-[calc(100%-16px)] list-disc rounded-2xl border border-line bg-surface p-1.5 text-fg shadow-panel marker:text-transparent forced-colors:marker:content-none ${menuClassName}`}
        >
          {items.map((item) => (
            <li key={item.key}>
              <button
                type="button"
                disabled={item.unavailable !== undefined}
                onClick={() => select(item)}
                className={`flex min-h-11 w-full items-center gap-2.5 rounded-[11px] px-2.5 py-1 text-start text-sm enabled:hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-brand-text disabled:cursor-not-allowed disabled:text-fg-muted ${item.danger ? "enabled:text-danger" : ""}`}
              >
                <LineIcon paths={item.icon} className="size-5 shrink-0" />
                <span>
                  {item.label}
                  {item.unavailable && <span className="block text-[13px]">{item.unavailable}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
