type LineIconProps = Readonly<{ paths: readonly string[]; className?: string; strokeWidth?: number }>;

/** A decorative line icon; the text next to it carries the meaning. */
export function LineIcon({ paths, className, strokeWidth = 1.7 }: LineIconProps) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
