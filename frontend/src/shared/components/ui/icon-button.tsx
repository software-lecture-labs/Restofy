import type { ComponentProps } from "react";
import { LineIcon } from "./line-icon";

type IconButtonProps = Omit<ComponentProps<"button">, "children" | "aria-label"> & {
  icon: readonly string[];
  /** Says what the button does and for what; the icon alone says neither. */
  label: string;
  strokeWidth?: number;
  /** While it works the icon turns and the button does nothing. */
  busy?: boolean;
};

/** A square button that shows only an icon. */
export function IconButton({
  icon,
  label,
  strokeWidth,
  busy = false,
  className = "",
  type = "button",
  onClick,
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      aria-disabled={busy || undefined}
      onClick={busy ? undefined : onClick}
      className={`grid size-11 shrink-0 place-items-center rounded-xl text-fg-muted transition-colors hover:bg-[var(--control-hover,var(--surface-muted))] hover:text-fg focus-visible:outline-2 focus-visible:outline-brand-text ${className}`}
      {...props}
    >
      <LineIcon
        paths={icon}
        strokeWidth={strokeWidth}
        className={`size-5 ${busy ? "motion-safe:animate-spin" : ""}`}
      />
    </button>
  );
}
