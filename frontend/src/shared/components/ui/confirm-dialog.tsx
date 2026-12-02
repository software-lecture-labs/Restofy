"use client";

import { useState } from "react";
import { ActionButton } from "./action-button";
import { Dialog } from "./dialog";

type ConfirmDialogProps = Readonly<{
  title: string;
  text: string;
  confirmLabel: string;
  cancelLabel: string;
  /** Stays open, and cannot be closed, until this is over. */
  onConfirm: () => Promise<void>;
  onClose: () => void;
}>;

/** Asks before an action that cannot be taken back. */
export function ConfirmDialog({ title, text, confirmLabel, cancelLabel, onConfirm, onClose }: ConfirmDialogProps) {
  const [busy, setBusy] = useState(false);
  const confirm = async () => {
    if (busy) return;
    setBusy(true);
    await onConfirm();
    onClose();
  };
  return (
    <Dialog title={title} busy={busy} onClose={onClose}>
      <p className="mb-3.5 text-fg-muted">{text}</p>
      <div className="mt-2 flex gap-2 *:min-h-12 *:flex-1">
        <ActionButton
          aria-disabled={busy || undefined}
          onClick={busy ? undefined : onClose}
          className="aria-disabled:opacity-60"
        >
          {cancelLabel}
        </ActionButton>
        <ActionButton
          look="primary"
          aria-disabled={busy || undefined}
          onClick={() => void confirm()}
          className="aria-disabled:opacity-60"
        >
          {confirmLabel}
        </ActionButton>
      </div>
    </Dialog>
  );
}
