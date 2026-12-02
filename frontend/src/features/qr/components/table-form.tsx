"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, type ReactNode } from "react";
import { ActionButton } from "@/shared/components/ui/action-button";
import { InputField } from "@/shared/components/ui/input-field";
import { useProblemText } from "@/shared/hooks/use-problem-text";
import { isNumberProblem, type TableFormState } from "../hooks/use-table-form";

type TableFormProps = Readonly<{
  form: TableFormState;
  isNew: boolean;
  onCancel: () => void;
  /** The capacity, where the person does not set it by the chairs. */
  children?: ReactNode;
  fieldClassName: string;
  buttonsClassName: string;
}>;

/** The fields of a table, the same on the stage and in the window. */
export function TableForm({ form, isNew, onCancel, children, fieldClassName, buttonsClassName }: TableFormProps) {
  const t = useTranslations("tables.form");
  const problemText = useProblemText();
  const number = useRef<HTMLInputElement>(null);
  const { values, problem, busy, change } = form;

  useEffect(() => {
    if (isNumberProblem(problem)) number.current?.focus();
  }, [problem]);

  const numberError =
    problem?.kind === "numberMissing" || problem?.kind === "numberTaken" ? t(problem.kind) : undefined;
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.submit();
      }}
    >
      <InputField
        ref={number}
        label={t("number")}
        error={numberError}
        value={values.number}
        onChange={({ target }) => change({ number: target.value })}
        required
        maxLength={40}
        autoComplete="off"
        className={fieldClassName}
      />
      <InputField
        label={t("name")}
        value={values.name}
        onChange={({ target }) => change({ name: target.value })}
        maxLength={120}
        autoComplete="off"
        className={fieldClassName}
      />
      {children}
      {problem && problem.kind !== "numberMissing" && problem.kind !== "numberTaken" && (
        <p role="alert" className="text-sm text-danger">
          {problemText(problem)}
        </p>
      )}
      <div className={`flex gap-2 *:min-h-12 *:flex-1 ${buttonsClassName}`}>
        <ActionButton onClick={onCancel} disabled={busy}>
          {t("cancel")}
        </ActionButton>
        <ActionButton type="submit" look="primary" aria-disabled={busy || undefined} className="aria-disabled:opacity-60">
          {t(isNew ? "create" : "save")}
        </ActionButton>
      </div>
    </form>
  );
}
