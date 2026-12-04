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
  eye: ["M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z", "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"],
  down: ["M12 4v11", "M7.5 11 12 15.5 16.5 11", "M5 20h14"],
  qr: ["M4 4h6v6H4z", "M14 4h6v6h-6z", "M4 14h6v6H4z", "M14 14h2v2", "M20 14v6h-6"],
  rotate: ["M4 4h6v6H4z", "M20 13a6 6 0 1 1-2-4.5", "M20 5v4h-4"],
  add: ["M12 5v14", "M5 12h14"],
  archive: ["M4 7h16", "M9 7V4h6v3", "M6 7l1 13h10l1-13"],
};

type Props = Readonly<{ table: Table; title: string; actions: TableActions }>;

/** Says what a button does and for which table. */
function useLabel(title: string) {
  const t = useTranslations("tables.actions");
  return (action: string) => t("of", { table: title, action });
}

/** Makes the code of a table, or shows and saves the one it has; nothing while it is not known. */
function QrButtons({ title, actions }: Omit<Props, "table">) {
  const t = useTranslations("tables.actions");
  const labelOf = useLabel(title);
  const { code } = actions;
  const busy = actions.busy === "qr" || undefined;
  if (code === undefined) return null;
  if (code === null) {
    return (
      <ActionButton
        aria-label={labelOf(t("createQr"))}
        aria-disabled={busy}
        onClick={busy ? undefined : actions.createQr}
        className="w-[88px] border-fg-muted! px-0! text-sm text-fg aria-disabled:opacity-60"
      >
        {t("createQr")}
      </ActionButton>
    );
  }
  return (
    <>
      <IconButton icon={icons.eye} label={labelOf(t("previewQr"))} title={t("previewQr")} onClick={actions.previewQr} />
      <IconButton
        icon={icons.down}
        label={labelOf(t("downloadQr"))}
        title={t("downloadQr")}
        aria-disabled={busy}
        onClick={busy ? undefined : actions.downloadQr}
      />
    </>
  );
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

/** Takes a passive table into use; its code is made or switched on with it. */
function Wake({ title, actions, className }: Omit<Props, "table"> & Readonly<{ className: string }>) {
  const t = useTranslations("tables.actions");
  const labelOf = useLabel(title);
  const { code } = actions;
  const activation = code?.status === "inactive" ? "activateWithQr" : "activate";
  const label = t(code === null ? "activateWithNewQr" : activation);
  return (
    <ActionButton
      look="primary"
      aria-label={labelOf(label)}
      aria-disabled={actions.busy === "active" || undefined}
      onClick={() => actions.setActive(true)}
      className={`leading-[1.2] whitespace-normal! ${className}`}
      data-wake=""
    >
      <LineIcon paths={icons.power} className="size-5 shrink-0" />
      {label}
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

/** Deleting a table; not while people sit at it or it is being cleaned. */
function useArchiveItem({ status }: Table, actions: TableActions): MenuItem {
  const t = useTranslations("tables.actions");
  return {
    key: "archive",
    label: t("archive"),
    icon: icons.archive,
    onSelect: actions.archive,
    danger: true,
    unavailable: status === "occupied" || status === "cleaning" ? t(status) : undefined,
  };
}

/** What the menu of a passive table offers; the rest of its actions wait until it is in use again. */
function usePassiveItems(table: Table, actions: TableActions): MenuItem[] {
  const t = useTranslations("tables.actions");
  return [
    ...(actions.code ? [{ key: "preview", label: t("previewQr"), icon: icons.eye, onSelect: actions.previewQr }] : []),
    { key: "refresh", label: t("refresh"), icon: icons.refresh, onSelect: actions.refresh },
    { key: "edit", label: t("edit"), icon: icons.edit, onSelect: actions.edit },
    useArchiveItem(table, actions),
  ];
}

/** What the menu of a table in use offers: its code, on a card also taking it out of use, and deleting it. */
function useItems(table: Table, actions: TableActions, { onCard }: Readonly<{ onCard: boolean }>): MenuItem[] {
  const t = useTranslations("tables.actions");
  const archive = useArchiveItem(table, actions);
  const { status } = table;
  const qr = qrItems(actions, t);
  if (!onCard || status === "passive") return [...qr, archive];
  return [
    ...qr,
    {
      key: "deactivate",
      label: t("deactivate"),
      icon: icons.power,
      onSelect: () => actions.setActive(false),
      unavailable: status === "free" ? undefined : t(status),
    },
    archive,
  ];
}

function qrItems(actions: TableActions, t: ReturnType<typeof useTranslations<"tables.actions">>): MenuItem[] {
  const { code } = actions;
  if (code === undefined) return [];
  if (code === null) {
    return [{ key: "create", label: t("createQr"), icon: icons.add, onSelect: actions.createQr }];
  }
  const active = code.status === "active";
  const toggle = {
    key: "qr",
    label: t(active ? "qrOff" : "qrOn"),
    icon: icons.qr,
    onSelect: () => actions.setQrActive(!active),
  };
  return active
    ? [{ key: "rotate", label: t("rotateQr"), icon: icons.rotate, onSelect: actions.rotateQr }, toggle]
    : [toggle];
}

/** The actions on the card of a table. */
export function CardActions({ table, title, actions }: Props) {
  const passiveItems = usePassiveItems(table, actions);
  const items = useItems(table, actions, { onCard: true });
  if (table.status === "passive") {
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
  return (
    <div className="flex justify-between px-1.5 pt-0.5 pb-1.5">
      <QrButtons title={title} actions={actions} />
      <RefreshAndEdit title={title} actions={actions} />
      <More title={title} items={items} menuClassName="end-2 bottom-[54px]" />
    </div>
  );
}

/** The switch and the actions at the end of a line. */
export function RowActions({ table, title, actions }: Props) {
  const t = useTranslations("tables.actions");
  const passiveItems = usePassiveItems(table, actions);
  const items = useItems(table, actions, { onCard: false });
  const passive = table.status === "passive";
  const inUse = table.status === "occupied" || table.status === "cleaning";
  const menuClassName = "end-2 top-[50px] max-[700px]:top-auto max-[700px]:bottom-[54px]";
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
      <div
        className={`col-[6] flex justify-end max-[1180px]:col-[3/5] max-[1180px]:row-[2] max-[700px]:col-[1/-1] max-[700px]:row-[3] max-[700px]:justify-between ${passive ? "gap-1" : ""}`}
      >
        {passive ? (
          <>
            <Wake title={title} actions={actions} className="w-44 px-2! py-0.5 text-sm max-[700px]:flex-1" />
            <More title={title} items={passiveItems} menuClassName={menuClassName} />
          </>
        ) : (
          <>
            <QrButtons title={title} actions={actions} />
            <RefreshAndEdit title={title} actions={actions} />
            <More title={title} items={items} menuClassName={menuClassName} />
          </>
        )}
      </div>
    </>
  );
}
