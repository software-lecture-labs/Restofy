"use client";

import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { IconButton } from "./icon-button";

const CLOSE_ICON = ["M6 6l12 12", "M18 6 6 18"];

type DialogProps = Readonly<{
  title: string;
  closeLabel?: string;
  /** Cannot be closed while it works. */
  busy?: boolean;
  onClose: () => void;
  children: ReactNode;
}>;

/** A window over the page. It is open as long as it is rendered and gives the focus back afterwards. */
export function Dialog({ title, closeLabel, busy = false, onClose, children }: DialogProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (typeof element.showModal === "function") element.showModal();
    else element.open = true;
    return () => element.close?.();
  }, []);
  const leave = () => {
    if (!busy) onClose();
  };
  return (
    <dialog
      ref={dialog}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        leave();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        // The browser closes a window on the second Escape whatever the page says about it.
        event.preventDefault();
        leave();
      }}
      onPointerDown={({ target, currentTarget }) => {
        if (target === currentTarget) leave();
      }}
      className="m-auto w-[min(26rem,calc(100vw-32px))] rounded-3xl border border-line bg-surface text-fg backdrop:bg-[rgb(14_11_9/0.6)]"
    >
      <div className="p-[22px]">
        <div className="mb-1.5 flex items-center justify-between gap-3">
          <h2 id={id} className="text-xl font-semibold">
            {title}
          </h2>
          {closeLabel ? <IconButton label={closeLabel} icon={CLOSE_ICON} disabled={busy} onClick={leave} /> : null}
        </div>
        {children}
      </div>
    </dialog>
  );
}
