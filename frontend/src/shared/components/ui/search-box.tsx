import type { Ref } from "react";
import { LineIcon } from "./line-icon";

const icon = ["M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z", "M16 16l4.5 4.5"];

type SearchBoxProps = Readonly<{
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
  /** The field itself, to move the focus there. */
  ref?: Ref<HTMLInputElement>;
}>;

/** A field that searches in a list on the screen. */
export function SearchBox({ label, placeholder, value, onChange, className = "", ref }: SearchBoxProps) {
  return (
    <div className={`relative ${className}`}>
      <LineIcon paths={icon} className="pointer-events-none absolute start-3.5 top-3 size-5 text-fg-muted" />
      <input
        ref={ref}
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-11 w-full rounded-[14px] border border-line bg-surface-muted ps-11 pe-3.5 text-fg caret-brand-text accent-brand placeholder:text-fg-muted placeholder:opacity-100 focus:outline-2 focus:outline-brand-text"
      />
    </div>
  );
}
