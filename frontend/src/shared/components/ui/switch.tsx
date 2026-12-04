import type { ComponentProps } from "react";

type SwitchProps = Omit<ComponentProps<"button">, "children" | "role" | "onChange" | "onClick"> & {
  checked: boolean;
  onChange: (checked: boolean) => void;
};

/** Turns something on or off at once. The name comes from `aria-label` or `aria-labelledby`. */
export function Switch({ checked, onChange, className = "", ...props }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative size-11 shrink-0 rounded-xl focus-visible:outline-2 focus-visible:outline-brand-text disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
      {...props}
    >
      <span
        className={`absolute inset-x-0.5 inset-y-2.5 rounded-xl border transition-colors ${checked ? "border-brand-text bg-brand" : "border-fg-muted bg-surface-muted"}`}
      />
      <span
        className={`absolute start-1.5 top-3.5 size-4 rounded-full transition-[translate,background-color] duration-180 motion-reduce:transition-none ${checked ? "translate-x-4 bg-brand-fg" : "bg-fg-muted"}`}
      />
    </button>
  );
}
