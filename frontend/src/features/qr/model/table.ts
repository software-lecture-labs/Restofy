/** A table as the QR service answers it; fields the screen does not use are left out. */
export interface TableResponse {
  id: string;
  tableNumber: string;
  displayName: string | null;
  capacity: number | null;
  operationalStatus: "AVAILABLE" | "OCCUPIED" | "CLEANING" | "DISABLED";
  isActive: boolean;
  version: number;
}

export type TableStatus = "free" | "occupied" | "cleaning" | "passive";

export interface Table {
  id: string;
  number: string;
  /** Empty when the restaurant gave the table no name. */
  name: string;
  capacity: number | null;
  status: TableStatus;
  version: number;
}

/** What an administrator decides about a table. */
export type TableValues = Pick<Table, "number" | "name" | "capacity">;

export function sameValues(one: TableValues, other: TableValues): boolean {
  return one.number === other.number && one.name === other.name && one.capacity === other.capacity;
}

export const largestCapacity = 999;

/**
 * A capacity as it is typed: nothing or a zero means that there is none. Anything but a whole number up to the largest
 * is refused, never changed into one.
 */
export function capacityOf(text: string): number | null | "invalid" {
  const typed = text.trim();
  if (!/^\d*$/.test(typed)) return "invalid";
  const capacity = Number(typed);
  return capacity > largestCapacity ? "invalid" : capacity || null;
}

export type TableFilter = "all" | "active" | "passive";

const inUse = { AVAILABLE: "free", OCCUPIED: "occupied", CLEANING: "cleaning", DISABLED: "passive" } as const;

export function toTable(response: TableResponse): Table {
  return {
    id: response.id,
    number: response.tableNumber,
    name: response.displayName ?? "",
    capacity: response.capacity,
    status: response.isActive ? inUse[response.operationalStatus] : "passive",
    version: response.version,
  };
}

/** Orders the tables the way people count them: 2 comes before 10. */
export function sortTables(tables: readonly Table[], locale: string): Table[] {
  return [...tables].sort((a, b) => a.number.localeCompare(b.number, locale, { numeric: true }));
}

/** Searches in the number and the shown title; the language decides about capitals (I and ı in Turkish). */
export function findTables(
  tables: readonly Table[],
  { query, filter, locale, titleOf }: Readonly<{
    query: string;
    filter: TableFilter;
    locale: string;
    titleOf: (table: Table) => string;
  }>,
): Table[] {
  const wanted = query.toLocaleLowerCase(locale).trim();
  return tables.filter(
    (table) =>
      (filter === "all" || (filter === "passive") === (table.status === "passive")) &&
      `${table.number} ${titleOf(table)}`.toLocaleLowerCase(locale).includes(wanted),
  );
}

export type TableCounts = Record<"total" | TableStatus, number>;

export function countTables(tables: readonly Table[]): TableCounts {
  const counts: TableCounts = { total: tables.length, free: 0, occupied: 0, cleaning: 0, passive: 0 };
  for (const { status } of tables) counts[status] += 1;
  return counts;
}
