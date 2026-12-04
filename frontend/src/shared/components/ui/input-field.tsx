import { useId, type ComponentProps } from "react";

type InputFieldProps = Omit<ComponentProps<"input">, "id"> & { label: string; error?: string };

/** A field under its label. `TextField` is the larger one of the sign-in forms. */
export function InputField({ label, error, className = "", ...props }: InputFieldProps) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={error !== undefined}
        aria-describedby={error === undefined ? undefined : `${id}-error`}
        className="mt-[5px] h-[46px] w-full rounded-[14px] border border-line bg-surface-muted px-3.5 text-base text-fg caret-brand-text focus:outline-2 focus:outline-brand-text aria-invalid:border-danger"
        {...props}
      />
      {error !== undefined && (
        <p id={`${id}-error`} className="mt-1 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
