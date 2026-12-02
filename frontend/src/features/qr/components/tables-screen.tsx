"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { useStaffRole } from "@/features/auth";
import { ActionButton } from "@/shared/components/ui/action-button";
import { ConfirmDialog } from "@/shared/components/ui/confirm-dialog";
import { EmptyState } from "@/shared/components/ui/empty-state";
import { LineIcon } from "@/shared/components/ui/line-icon";
import { Pagination } from "@/shared/components/ui/pagination";
import { Popover } from "@/shared/components/ui/popover";
import { ProblemNotice } from "@/shared/components/ui/problem-notice";
import { SearchBox } from "@/shared/components/ui/search-box";
import { SegmentedControl } from "@/shared/components/ui/segmented-control";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { StatList } from "@/shared/components/ui/stat-list";
import { StatusDot } from "@/shared/components/ui/status-dot";
import { Switch } from "@/shared/components/ui/switch";
import { Toast } from "@/shared/components/ui/toast";
import { useBrowserSetting } from "@/shared/hooks/use-browser-setting";
import { useReducedMotion } from "@/shared/hooks/use-reduced-motion";
import { useToast } from "@/shared/hooks/use-toast";
import { useQrChanges, type QrChanges } from "../hooks/use-qr-changes";
import { useQrCodes, type KnownQrCode } from "../hooks/use-qr-codes";
import { useStageMotion } from "../hooks/use-stage-motion";
import { useTableActions, type TableActions } from "../hooks/use-table-actions";
import { useTableChanges } from "../hooks/use-table-changes";
import { useTables } from "../hooks/use-tables";
import type { QrCode } from "../model/qr-code";
import { countTables, findTables, sortTables, type Table, type TableFilter } from "../model/table";
import { QrPreview } from "./qr-preview";
import { TableCard } from "./table-card";
import { TableDialog } from "./table-dialog";
import { TableRow } from "./table-row";
import { TableStage } from "./table-stage";
import { statusDots } from "./table-state";

const perPage = 12;
/** The last chair of a full page has arrived by then. */
const openingTime = 1900;
const planGrid = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,232px),1fr))] gap-3";
type TableWindow =
  | { work: "preview" | "rotate"; table: Table; code: QrCode }
  | { work: "archive"; table: Table };

const icons = {
  add: ["M12 5v14", "M5 12h14"],
  settings: [
    "M4 8h9",
    "M17 8h3",
    "M4 16h3",
    "M11 16h9",
    "M15 10.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
    "M9 18.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  ],
  refresh: ["M20 11a8 8 0 1 0-2.3 6.3", "M20 5v6h-6"],
  plan: ["M4 4h7v7H4z", "M13 4h7v7h-7z", "M4 13h7v7H4z", "M13 13h7v7h-7z"],
  list: ["M4 6h16", "M4 12h16", "M4 18h16"],
};

/**
 * The tables of the restaurant with the state of each and of its QR code. Administrators change them and waiters only
 * look; the kitchen is not let in, as the backend would refuse it the list anyway.
 */
export function TablesScreen() {
  const t = useTranslations("tables");
  const role = useStaffRole();
  if (role !== "ADMIN" && role !== "WAITER") return <EmptyState text={t("notAllowed")} />;
  return <TablesBoard isAdmin={role === "ADMIN"} />;
}

function TablesBoard({ isAdmin }: Readonly<{ isAdmin: boolean }>) {
  const t = useTranslations("tables");
  const locale = useLocale();
  const store = useTables();
  const { tables, problem, busy, revision, reload } = store;
  const changes = useTableChanges(store);
  const [message, show] = useToast();
  const [view, setView] = useBrowserSetting("tables.view", ["plan", "list"]);
  const [animations, setAnimations] = useBrowserSetting("tables.animations", ["on", "off"]);
  const animated = animations === "on";
  const reduced = useReducedMotion();
  const moves = animated && !reduced;
  const [editing, setEditing] = useState<{ table: Table | null } | null>(null);
  const staged = editing !== null && animated;
  const host = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const motion = useStageMotion(host, layer, { staged, moves });
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<TableFilter>("all");
  const searchField = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const opened = useOpened(tables !== null);
  /** The window that is open over the tables. */
  const [asked, setAsked] = useState<TableWindow | null>(null);
  /** The button that opened the last window went with its table. */
  const lostFocus = useRef(false);
  useLayoutEffect(() => {
    if (asked || !lostFocus.current) return;
    lostFocus.current = false;
    if (document.activeElement === null || document.activeElement === document.body) {
      list.current?.focus({ preventScroll: true });
    }
  }, [asked]);

  const titleOf = ({ name, number }: Table) => name || (/^\d/.test(number) ? t("title", { number }) : number);
  const found = findTables(sortTables(tables ?? [], locale), { query, filter, locale, titleOf });
  const { page, pages, shown, setWantedPage, setGoTo } = useTablePage(found);
  const codes = useQrCodes(
    shown.map(({ id }) => id),
    { enabled: isAdmin, revision },
  );

  const open = (table: Table | null) => {
    if (animated) motion.leave(table?.id ?? null);
    setEditing({ table });
  };
  const close = (id: string | null) => {
    if (staged) motion.comeBack(id);
    setEditing(null);
  };
  const saved = (table: Table) => {
    if (!editing?.table) {
      search("");
      choose("all");
    }
    setGoTo(table.id);
    if (!staged) motion.follow(table.id);
    close(table.id);
    show(t(editing?.table ? "done.saved" : "done.created"));
  };
  const refreshAll = async () => {
    if (!busy && (await reload())) show(t("done.refreshedAll"));
  };
  const qr = useQrChanges({ codes, tables: store });
  const { actionsOf, woken, rotate, archive, fileOf } = useTableActions({
    tables: store,
    codes,
    changes,
    qr,
    titleOf,
    edit: open,
    preview: (table, code) => setAsked({ work: "preview", table, code }),
    confirmRotate: (table, code) => setAsked({ work: "rotate", table, code }),
    confirmArchive: (table) => setAsked({ work: "archive", table }),
    show,
  });
  const archiveAndRestoreFocus = async (table: Table) => {
    if (await archive(table)) lostFocus.current = true;
  };

  const search = (value: string) => {
    setQuery(value);
    setWantedPage(0);
  };
  const choose = (value: TableFilter) => {
    setFilter(value);
    setWantedPage(0);
  };
  const clear = () => {
    search("");
    choose("all");
    searchField.current?.focus();
  };
  const turnTo = (target: number) => {
    setWantedPage(target);
    list.current?.scrollIntoView?.({ block: "start", behavior: moves ? "smooth" : "auto" });
  };
  const emptyAnnouncement = busy ? t("loading") : "";
  const announcement = tables === null ? emptyAnnouncement : t("found", { count: found.length });
  const formProps = {
    table: editing?.table ?? null,
    save: changes.save,
    onSaved: saved,
    onCancel: () => close(editing?.table?.id ?? null),
  };

  return (
    <>
      <div ref={host} className="relative flex flex-col gap-4">
        <output className="sr-only">
          {announcement}
        </output>
        {problem && <ProblemNotice problem={problem} onRetry={reload} />}
        {tables === null ? (
          !problem && <Loading />
        ) : (
          <div data-browse="" hidden={staged} className="flex flex-col gap-4">
            <Summary tables={tables} animate={moves} />
            <div className="flex flex-wrap items-center gap-2">
              <SearchBox
                ref={searchField}
                label={t("search.label")}
                placeholder={t("search.placeholder")}
                value={query}
                onChange={search}
                className={`max-w-[300px] min-w-0 flex-[1_1_220px] max-[700px]:max-w-none ${isAdmin ? "max-[700px]:basis-[calc(100%-52px)]" : "max-[700px]:basis-full"}`}
              />
              {isAdmin && (
                <Popover label={t("settings.label")} icon={icons.settings}>
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-semibold">{t("settings.animations")}</span>
                    <Switch
                      aria-label={t("settings.animations")}
                      checked={animated}
                      onChange={(on) => setAnimations(on ? "on" : "off")}
                    />
                  </div>
                  <p className="mt-0.5 text-sm text-fg-muted">{t("settings.animationsHint")}</p>
                </Popover>
              )}
              <SegmentedControl
                label={t("filter.label")}
                value={filter}
                onChange={choose}
                options={(["all", "active", "passive"] as const).map((value) => ({ value, label: t(`filter.${value}`) }))}
                className="max-[700px]:flex-1"
              />
              <SegmentedControl
                label={t("view.label")}
                value={view}
                onChange={setView}
                options={(["plan", "list"] as const).map((value) => ({
                  value,
                  label: t(`view.${value}`),
                  icon: icons[value],
                }))}
              />
              <div className="ms-auto flex gap-2 max-[700px]:ms-0 max-[700px]:w-full max-[700px]:flex-wrap max-[700px]:*:flex-1">
                <ActionButton
                  aria-disabled={busy}
                  onClick={() => void refreshAll()}
                  className="aria-disabled:opacity-60 max-[700px]:px-2!"
                >
                  <LineIcon paths={icons.refresh} className={`size-5 shrink-0 ${busy ? "motion-safe:animate-spin" : ""}`} />
                  {t("refreshAll")}
                </ActionButton>
                {isAdmin && (
                  <ActionButton
                    look="primary"
                    onClick={() => open(null)}
                    className="max-[700px]:px-2!"
                    data-new-table=""
                  >
                    <LineIcon paths={icons.add} className="size-5 shrink-0" />
                    {t("new")}
                  </ActionButton>
                )}
              </div>
            </div>
            <div ref={list} data-list="" tabIndex={-1} className="flex scroll-mt-24 flex-col gap-4 focus:outline-none">
              <TableResults
                empty={tables.length === 0}
                shown={shown}
                view={view}
                motion={moves}
                woken={woken}
                titleOf={titleOf}
                codeOf={isAdmin ? codes.codeOf : undefined}
                actionsOf={isAdmin ? actionsOf : undefined}
                onClear={clear}
                opened={opened}
              />
              {pages > 1 && (
                <Pagination
                  page={page}
                  pages={pages}
                  summary={t("range", {
                    from: page * perPage + 1,
                    to: page * perPage + shown.length,
                    total: found.length,
                  })}
                  onChange={turnTo}
                />
              )}
            </div>
          </div>
        )}
        {editing && <TableEditor form={formProps} animated={animated} moves={moves} titleOf={titleOf} />}
        <div ref={layer} aria-hidden="true" className="pointer-events-none absolute inset-0 z-4 overflow-clip" />
      </div>
      {asked && (
        <TableActionDialog
          asked={asked}
          titleOf={titleOf}
          fileOf={fileOf}
          read={qr.readImage}
          rotate={rotate}
          archive={archiveAndRestoreFocus}
          onClose={() => setAsked(null)}
        />
      )}
      <Toast message={message} />
    </>
  );
}

function TableEditor({ form, animated, moves, titleOf }: Readonly<{
  form: ComponentProps<typeof TableDialog>;
  animated: boolean;
  moves: boolean;
  titleOf: (table: Table) => string;
}>) {
  const t = useTranslations("tables");
  if (!animated) return <TableDialog {...form} />;
  return <TableStage {...form} title={form.table ? titleOf(form.table) : t("form.new")} moves={moves} />;
}

function useTablePage(found: readonly Table[]) {
  const [wantedPage, setWantedPage] = useState(0);
  const [goTo, setGoTo] = useState<string | null>(null);
  if (goTo !== null) {
    setGoTo(null);
    const place = found.findIndex(({ id }) => id === goTo);
    if (place >= 0) setWantedPage(Math.floor(place / perPage));
  }
  const pages = Math.max(1, Math.ceil(found.length / perPage));
  const page = Math.min(wantedPage, pages - 1);
  const shown = found.slice(page * perPage, (page + 1) * perPage);
  return { page, pages, shown, setWantedPage, setGoTo };
}

function TableResults({
  empty, shown, view, motion, opened, woken, titleOf, codeOf, actionsOf, onClear,
}: Readonly<{
  empty: boolean;
  shown: readonly Table[];
  view: "plan" | "list";
  motion: boolean;
  opened: boolean;
  woken: string | null;
  titleOf: (table: Table) => string;
  codeOf?: (id: string) => KnownQrCode;
  actionsOf?: (table: Table) => TableActions;
  onClear: () => void;
}>) {
  const t = useTranslations("tables");
  if (empty) return <EmptyState text={t("empty")} />;
  if (shown.length === 0) {
    return (
      <EmptyState text={t("noMatch")}>
        <ActionButton onClick={onClear}>{t("clear")}</ActionButton>
      </EmptyState>
    );
  }
  const Item = view === "plan" ? TableCard : TableRow;
  const layout = view === "plan" ? planGrid : "rounded-[20px] border border-line";
  return (
    <ul className={`list-disc marker:text-transparent ${layout} ${motion && !opened ? "enter" : ""}`}>
      {shown.map((table, order) => (
        <Item
          key={table.id}
          table={table}
          title={titleOf(table)}
          code={codeOf?.(table.id)}
          actions={actionsOf?.(table)}
          woken={motion && woken === table.id}
          order={order}
        />
      ))}
    </ul>
  );
}

function TableActionDialog({
  asked, titleOf, fileOf, read, rotate, archive, onClose,
}: Readonly<{
  asked: TableWindow;
  titleOf: (table: Table) => string;
  fileOf: (table: Table) => string;
  read: QrChanges["readImage"];
  rotate: (table: Table, code: QrCode) => Promise<unknown>;
  archive: (table: Table) => Promise<void>;
  onClose: () => void;
}>) {
  const t = useTranslations("tables");
  if (asked.work === "preview") {
    return (
      <QrPreview
        title={titleOf(asked.table)}
        code={asked.code}
        fileName={fileOf(asked.table)}
        read={() => read(asked.table.id, asked.code)}
        onClose={onClose}
      />
    );
  }
  if (asked.work === "rotate") {
    return (
      <ConfirmDialog
        title={t("qrDialog.rotateTitle")}
        text={t("qrDialog.rotateText")}
        confirmLabel={t("qrDialog.rotate")}
        cancelLabel={t("qrDialog.cancel")}
        onConfirm={async () => {
          await rotate(asked.table, asked.code);
        }}
        onClose={onClose}
      />
    );
  }
  return (
    <ConfirmDialog
      look="danger"
      title={t("archiveDialog.title", { table: titleOf(asked.table) })}
      text={t("archiveDialog.text")}
      confirmLabel={t("archiveDialog.confirm")}
      cancelLabel={t("qrDialog.cancel")}
      onConfirm={() => archive(asked.table)}
      onClose={onClose}
    />
  );
}

/** Whether the opening of the screen is over. */
function useOpened(visible: boolean): boolean {
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => setOpened(true), openingTime);
    return () => clearTimeout(timer);
  }, [visible]);
  return opened;
}

function Summary({ tables, animate }: Readonly<{ tables: readonly Table[]; animate: boolean }>) {
  const t = useTranslations("tables");
  const counts = countTables(tables);
  return (
    <StatList
      label={t("summary")}
      animate={animate}
      stats={[
        { key: "total", label: t("counts.total"), value: counts.total },
        ...(["free", "occupied", "cleaning", "passive"] as const).map((status) => ({
          key: status,
          label: t(`counts.${status}`),
          value: counts[status],
          marker: <StatusDot shape={statusDots[status]} />,
        })),
      ]}
    />
  );
}

function Loading() {
  return (
    <>
      <Skeleton className="h-[50px] rounded-2xl" />
      <Skeleton className="h-11 max-w-[300px] rounded-[14px]" />
      <div className={planGrid}>
        {Array.from({ length: perPage }, (_, index) => (
          <Skeleton key={index} className="h-[240px] rounded-[20px]" />
        ))}
      </div>
    </>
  );
}
