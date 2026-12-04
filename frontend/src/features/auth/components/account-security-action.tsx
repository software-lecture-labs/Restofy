import { LineIcon } from "@/shared/components/ui/line-icon";

const CHEVRON = ["m9 6 6 6-6 6"];

type AccountSecurityActionProps = Readonly<{
  label: string;
  icon: readonly string[];
  expanded: boolean;
  onClick: () => void;
  disabled?: boolean;
}>;

export function AccountSecurityAction({ label, icon, expanded, onClick, disabled }: AccountSecurityActionProps) {
  return (
    <button
      type="button"
      aria-expanded={expanded}
      disabled={disabled}
      onClick={onClick}
      className="flex min-h-12 w-full items-center gap-3 rounded-xl px-2.5 py-2 text-start text-sm font-semibold hover:bg-surface-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand disabled:cursor-default"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand/10 text-brand-text">
        <LineIcon paths={icon} className="size-[18px]" />
      </span>
      <span className="min-w-0 flex-1">{label}</span>
      <LineIcon paths={CHEVRON} className={`size-4 shrink-0 text-fg-muted motion-safe:transition-transform ${expanded ? "rotate-90" : ""}`} />
    </button>
  );
}
