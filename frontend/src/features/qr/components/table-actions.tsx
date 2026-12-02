"use client";

import { useTranslations } from "next-intl";
import { ActionButton } from "@/shared/components/ui/action-button";
import { ActionMenu, type MenuItem } from "@/shared/components/ui/action-menu";
import { IconButton } from "@/shared/components/ui/icon-button";
import { LineIcon } from "@/shared/components/ui/line-icon";
import { Switch } from "@/shared/components/ui/switch";
import type { TableActions } from "../hooks/use-table-actions";
import type { Table } from "../model/table";

const icons = {
  refresh: ["M20 11a8 8 0 1 0-2.3 6.3", "M20 5v6h-6"],
  edit: ["M4 20h4L19 9l-4-4L4 16z", "M13 7l4 4"],
  power: ["M12 4v8", "M7 7a7 7 0 1 0 10 0"],
};

type Props = Readonly<{ table: Table; title: string; actions: TableActions }>;

/** Says what a button does and for which table. */
function useLabel(title: string) {
  const t = useTranslations("tables.actions");
  return (action: string) => t("of", { table: title, action });
}

function RefreshAndEdit({ title, actions }: Omit<Props, "table">) {
  const t = useTranslations("tables.actions");
  const labelOf = useLabel(title);
  return (
    <>
      <IconButton
        icon={icons.refresh}
        label={labelOf(t("refresh"))}
        title={t("refresh")}
        busy={actions.busy === "refresh"}
        onClick={actions.refresh}
      />
      <IconButton
        icon={icons.edit}
        label={labelOf(t("edit"))}
        title={t("edit")}
        onClick={actions.edit}
        data-edit=""
      />
    </>
  );
}

function Wake({ title, actions, className }: Omit<Props, "table"> & Readonly<{ className: string }>) {
  const t = useTranslations("tables.actions");
  const labelOf = useLabel(title);
  return (
    <ActionButton
      look="primary"
      aria-label={labelOf(t("activate"))}
      aria-disabled={actions.busy === "active" || undefined}
      onClick={() => actions.setActive(true)}
      className={`leading-[1.2] whitespace-normal! ${className}`}
      data-wake=""
    >
      <LineIcon paths={icons.power} className="size-5 shrink-0" />
      {t("activate")}
    </ActionButton>
  );
}

function More({
  title,
  items,
  ...classNames
}: Readonly<{ title: string; items: MenuItem[]; className?: string; menuClassName: string }>) {
  const t = useTranslations("tables.actions");
  const labelOf = useLabel(title);
  return <ActionMenu label={labelOf(t("more"))} title={t("more")} items={items} {...classNames} />;
}

/** What the menu of a passive table offers; the rest of its actions wait until it is in use again. */
function usePassiveItems({ refresh, edit }: TableActions): MenuItem[] {
  const t = useTranslations("tables.actions");
  return [
    { key: "refresh", label: t("refresh"), icon: icons.refresh, onSelect: refresh },
    { key: "edit", label: t("edit"), icon: icons.edit, onSelect: edit },
  ];
}

/** The actions on the card of a table. */
export function CardActions({ table, title, actions }: Props) {
  const t = useTranslations("tables.actions");
  const passiveItems = usePassiveItems(actions);
  const { status } = table;
  if (status === "passive") {
    return (
      <>
        <Wake title={title} actions={actions} className="mx-2.5 mt-1.5 mb-2.5 min-h-[52px]! text-[15px]" />
        {/* The button goes to the corner by itself: the menu is placed in the card, not in what is around the button. */}
        <More
          title={title}
          items={passiveItems}
          className="[&>button]:absolute [&>button]:end-2 [&>button]:top-2"
          menuClassName="end-2 top-[54px]"
        />
      </>
    );
  }
  const unavailable = status === "free" ? undefined : t(status);
  return (
    <div className="flex justify-between px-1.5 pt-0.5 pb-1.5">
      <RefreshAndEdit title={title} actions={actions} />
      <More
        title={title}
        items={[
          {
            key: "deactivate",
            label: t("deactivate"),
            icon: icons.power,
            onSelect: () => actions.setActive(false),
            unavailable,
          },
        ]}
        menuClassName="end-2 bottom-[54px]"
      />
    </div>
  );
}

/** The switch and the actions at the end of a line. */
export function RowActions({ table, title, actions }: Props) {
  const t = useTranslations("tables.actions");
  const passiveItems = usePassiveItems(actions);
  const passive = table.status === "passive";
  const inUse = table.status === "occupied" || table.status === "cleaning";
  return (
    <>
      {!passive && (
        <Switch
          aria-label={t("inUse", { table: title })}
          title={t(inUse ? "notNow" : "available")}
          checked
          disabled={inUse}
          onChange={actions.setActive}
          className="col-[5] max-[1180px]:col-[4] max-[1180px]:row-[1] max-[700px]:col-[3]"
        />
      )}
      <div className="col-[6] flex justify-end gap-1 max-[1180px]:col-[3/5] max-[1180px]:row-[2] max-[700px]:col-[1/-1] max-[700px]:row-[3] max-[700px]:justify-between">
        {passive ? (
          <>
            <Wake title={title} actions={actions} className="w-44 px-2! py-0.5 text-sm max-[700px]:flex-1" />
            <More
              title={title}
              items={passiveItems}
              menuClassName="end-2 top-[50px] max-[700px]:top-auto max-[700px]:bottom-[54px]"
            />
          </>
        ) : (
          <RefreshAndEdit title={title} actions={actions} />
        )}
      </div>
    </>
  );
}
