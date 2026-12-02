import { useState } from "react";
import { capacityOf, sameValues, type Table, type TableValues } from "../model/table";
import type { Outcome, SaveProblem } from "./use-table-changes";

export type TableFormProblem = SaveProblem | Readonly<{ kind: "numberMissing" }> | Readonly<{ kind: "capacityInvalid" }>;

export type SaveTable = (table: Table | null, values: TableValues) => Promise<Outcome<SaveProblem>>;

export interface TableFormState {
  values: TableValues;
  /** The capacity as it is shown: what the person typed stays there when it cannot be saved. */
  capacityText: string;
  capacityInvalid: boolean;
  problem: TableFormProblem | null;
  busy: boolean;
  change: (values: Partial<TableValues>) => void;
  typeCapacity: (text: string) => void;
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
  /** A capacity that was typed but cannot be saved; it is neither saved nor changed into one that can. */
  const [refused, setRefused] = useState<string | null>(null);

  const change = (changed: Partial<TableValues>) => {
    setValues((before) => ({ ...before, ...changed }));
    if (changed.number !== undefined && isNumberProblem(problem)) setProblem(null);
    if (changed.capacity === undefined) return;
    setRefused(null);
    if (problem?.kind === "capacityInvalid") setProblem(null);
  };

  const typeCapacity = (text: string) => {
    const capacity = capacityOf(text);
    if (capacity === "invalid") setRefused(text);
    else change({ capacity });
  };

  async function submit() {
    if (busy) return;
    const entered = { ...values, number: values.number.trim(), name: values.name.trim() };
    if (entered.number === "") {
      setProblem({ kind: "numberMissing" });
      return;
    }
    if (refused !== null) {
      setProblem({ kind: "capacityInvalid" });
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

  const capacityText = refused ?? String(values.capacity ?? "");
  return { values, capacityText, capacityInvalid: refused !== null, problem, busy, change, typeCapacity, submit };
}
