import { LineIcon } from "./line-icon";

interface Option<T extends string> {
  value: T;
  label: string;
  /** Shown instead of the label, which is then only read out. */
  icon?: readonly string[];
}

type SegmentedControlProps<T extends string> = Readonly<{
  label: string;
  options: readonly Option<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}>;

/** A choice between a few options that are all visible. */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  className = "",
}: SegmentedControlProps<T>) {
  return (
    <fieldset aria-label={label} className={`flex min-w-min gap-0.5 rounded-[14px] border border-line p-[3px] ${className}`}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          aria-label={option.icon && option.label}
          title={option.icon && option.label}
          onClick={() => onChange(option.value)}
          className={`-my-1 flex min-h-11 items-center justify-center rounded-[11px] border-y-4 border-transparent bg-clip-padding font-medium text-fg-muted hover:text-fg focus-visible:outline-2 focus-visible:outline-brand-text aria-pressed:bg-surface-muted aria-pressed:font-semibold aria-pressed:text-fg ${option.icon ? "w-11" : "flex-1 px-3.5 max-[700px]:px-1.5"}`}
        >
          {option.icon ? <LineIcon paths={option.icon} className="size-5" /> : option.label}
        </button>
      ))}
    </fieldset>
  );
}
