/** Holds the place of something that is still loading. */
export function Skeleton({ className = "" }: Readonly<{ className?: string }>) {
  return (
    <span aria-hidden="true" className={`block animate-pulse bg-surface-muted motion-reduce:animate-none ${className}`} />
  );
}
