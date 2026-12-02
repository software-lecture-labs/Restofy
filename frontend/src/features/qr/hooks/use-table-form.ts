import { useState } from "react";
import { sameValues, type Table, type TableValues } from "../model/table";
import type { Outcome, SaveProblem } from "./use-table-changes";

export type TableFormProblem = SaveProblem | Readonly<{ kind: "numberMissing" }>;

export type SaveTable = (table: Table | null, values: TableValues) => Promise<Outcome<SaveProblem>>;

export interface TableFormState {
  values: TableValues;
  problem: TableFormProblem | null;
  busy: boolean;
  change: (values: Partial<TableValues>) => void;
  submit: () => Promise<void>;
}

const valuesOf = ({ number, name, capacity }: TableValues): TableValues => ({ number, name, capacity });

export const isNumberProblem = (problem: TableFormProblem | null) =>
  problem?.kind === "numberMissing" || problem?.kind === "numberTaken";

/** What the person enters for a table, or for a new one when there is none yet. */
export function useTableForm(
  table: Table | null,
  save: SaveTable,
  onSaved: (table: Table) => void,
): TableFormState {
  const [base, setBase] = useState(table);
  const [values, setValues] = useState(() => valuesOf(table ?? { number: "", name: "", capacity: null }));
  const [problem, setProblem] = useState<TableFormProblem | null>(null);
  const [busy, setBusy] = useState(false);

  const change = (changed: Partial<TableValues>) => {
    setValues((before) => ({ ...before, ...changed }));
    if (changed.number !== undefined && isNumberProblem(problem)) setProblem(null);
  };

  async function submit() {
    if (busy) return;
    const entered = { ...values, number: values.number.trim(), name: values.name.trim() };
    if (entered.number === "") {
      setProblem({ kind: "numberMissing" });
      return;
    }
    setBusy(true);
    setProblem(null);
    const { table: now, problem: failure } = await save(base, entered);
    setBusy(false);
    if (!failure) {
      onSaved(now);
      return;
    }
    setProblem(failure);
    if (failure.kind !== "conflict" || !now) return;
    // Somebody else's change is shown before it can be overwritten.
    if (base && !sameValues(now, base)) setValues(valuesOf(now));
    setBase(now);
  }

  return { values, problem, busy, change, submit };
}
