"use client";

import { useTranslations } from "next-intl";
import { Dialog } from "@/shared/components/ui/dialog";
import { InputField } from "@/shared/components/ui/input-field";
import { useTableForm, type SaveTable } from "../hooks/use-table-form";
import { capacityOf, type Table } from "../model/table";
import { TableForm } from "./table-form";

type TableDialogProps = Readonly<{
  /** Nothing for a new one. */
  table: Table | null;
  save: SaveTable;
  onSaved: (table: Table) => void;
  onCancel: () => void;
}>;

/** Creates or edits a table in a plain window. */
export function TableDialog({ table, save, onSaved, onCancel }: TableDialogProps) {
  const t = useTranslations("tables.form");
  const form = useTableForm(table, save, onSaved);
  return (
    <Dialog title={t(table ? "edit" : "new")} busy={form.busy} onClose={onCancel}>
      <TableForm form={form} isNew={!table} onCancel={onCancel} fieldClassName="mb-3" buttonsClassName="mt-2">
        <InputField
          label={t("capacity")}
          value={form.values.capacity ?? ""}
          onChange={({ target }) => form.change({ capacity: capacityOf(target.value) })}
          inputMode="numeric"
          autoComplete="off"
          className="mb-3"
        />
      </TableForm>
    </Dialog>
  );
}
