const shapes = {
  outline: "rounded-full border-fg-muted",
  filled: "rounded-full border-brand-text bg-brand",
  half: "rounded-full border-fg-muted bg-[linear-gradient(90deg,var(--fg-muted)_50%,transparent_50%)]",
  dashed: "rounded-[3px] border-dashed border-fg-muted",
};

export type StatusDotShape = keyof typeof shapes;

/** The sign of a state, told apart by its shape and not only by colour. The text next to it names the state. */
export function StatusDot({ shape }: Readonly<{ shape: StatusDotShape }>) {
  return <span aria-hidden="true" className={`inline-block size-3 shrink-0 border-2 ${shapes[shape]}`} />;
}
