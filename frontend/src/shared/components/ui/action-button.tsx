import type { ComponentProps } from "react";

const looks = {
  plain: "border-line bg-surface font-medium hover:border-brand hover:text-brand-text",
  primary: "border-brand bg-brand font-semibold text-brand-fg hover:bg-brand-hover",
  danger: "border-danger bg-danger font-semibold text-surface hover:bg-danger/90",
};

type ActionButtonProps = ComponentProps<"button"> & { look?: keyof typeof looks };

/** A button of a toolbar, a card or a dialog. The wide one of the forms is `Button`. */
export function ActionButton({ look = "plain", className = "", type = "button", ...props }: ActionButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-[14px] border px-3.5 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text disabled:cursor-not-allowed disabled:opacity-45 ${looks[look]} ${className}`}
      {...props}
    />
  );
}
