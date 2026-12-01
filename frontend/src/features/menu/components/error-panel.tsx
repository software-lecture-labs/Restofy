"use client";

import { useMenuText } from "../i18n/use-menu-text";
import { isRetryable, type MenuErrorKind } from "../model/errors";
import { PrimaryAction, StatePanel } from "./state-panel";

type ErrorPanelProps = Readonly<{ kind: MenuErrorKind; onRetry: () => void }>;

export function ErrorPanel({ kind, onRetry }: ErrorPanelProps) {
  const t = useMenuText();
  return (
    <StatePanel
      role="alert"
      title={t(`states.errors.${kind}.title`)}
      text={t(`states.errors.${kind}.text`)}
      actions={isRetryable(kind) ? <PrimaryAction onClick={onRetry}>{t("states.retry")}</PrimaryAction> : undefined}
    />
  );
}
