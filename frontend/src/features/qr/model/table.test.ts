import { describe, expect, it } from "vitest";
import { capacityOf, countTables, findTables, sortTables, toTable, type Table, type TableResponse } from "./table";

const response = (change: Partial<TableResponse> = {}): TableResponse => ({
  id: "t1",
  tableNumber: "1",
  displayName: "Pencere kenarı",
  capacity: 4,
  operationalStatus: "AVAILABLE",
  isActive: true,
  version: 3,
  ...change,
});

const table = (number: string, change: Partial<Table> = {}): Table => ({
  id: number,
  number,
  name: "",
  capacity: 4,
  status: "free",
  version: 0,
  ...change,
});

const titleOf = ({ name, number }: Table) => name || `Masa ${number}`;
const numbers = (tables: readonly Table[]) => tables.map(({ number }) => number);

describe("toTable", () => {
  it("keeps what the screen needs", () => {
    expect(toTable(response())).toEqual({
      id: "t1",
      number: "1",
      name: "Pencere kenarı",
      capacity: 4,
      status: "free",
      version: 3,
    });
  });

  it("turns a missing name into an empty one", () => {
    expect(toTable(response({ displayName: null, capacity: null }))).toMatchObject({ name: "", capacity: null });
  });

  it.each([
    ["AVAILABLE", true, "free"],
    ["OCCUPIED", true, "occupied"],
    ["CLEANING", true, "cleaning"],
    ["DISABLED", true, "passive"],
    ["AVAILABLE", false, "passive"],
    ["OCCUPIED", false, "passive"],
  ] as const)("shows %s (active: %s) as %s", (operationalStatus, isActive, status) => {
    expect(toTable(response({ operationalStatus, isActive })).status).toBe(status);
  });
});

describe("sortTables", () => {
  it("orders the numbers the way people count", () => {
    const tables = ["10", "Bahçe 10", "2", "Bahçe 2", "1"].map((number) => table(number));
    expect(numbers(sortTables(tables, "tr"))).toEqual(["1", "2", "10", "Bahçe 2", "Bahçe 10"]);
    expect(numbers(tables)[0]).toBe("10");
  });
});

describe("findTables", () => {
  const tables = [
    table("1", { name: "Işıklı köşe" }),
    table("2", { status: "passive" }),
    table("İç 3", { status: "occupied" }),
    table("4", { status: "cleaning" }),
  ];
  const find = (query: string, filter: "all" | "active" | "passive" = "all") =>
    numbers(findTables(tables, { query, filter, locale: "tr", titleOf }));

  it.each([
    ["", ["1", "2", "İç 3", "4"]],
    ["  ", ["1", "2", "İç 3", "4"]],
    ["IŞIK", ["1"]],
    ["iç", ["İç 3"]],
    ["masa 4", ["4"]],
    ["9", []],
  ])("finds %j in the number and the title", (query, expected) => {
    expect(find(query)).toEqual(expected);
  });

  it("shows every table that is in use as active", () => {
    expect(find("", "active")).toEqual(["1", "İç 3", "4"]);
    expect(find("", "passive")).toEqual(["2"]);
  });

  it("applies the search and the filter together", () => {
    expect(find("masa", "passive")).toEqual(["2"]);
  });
});

describe("countTables", () => {
  it("counts every state", () => {
    const tables = [table("1"), table("2"), table("3", { status: "occupied" }), table("4", { status: "passive" })];
    expect(countTables(tables)).toEqual({ total: 4, free: 2, occupied: 1, cleaning: 0, passive: 1 });
  });
});

describe("capacityOf", () => {
  it.each([
    ["", null],
    ["  ", null],
    ["0", null],
    [" 12 ", 12],
    ["1", 1],
    ["999", 999],
  ])("reads %j as %j", (text, capacity) => {
    expect(capacityOf(text)).toBe(capacity);
  });

  it.each(["1000", "2.5", "2,5", "2x", "-3", "1e2", "٣"])("refuses %j instead of changing it", (text) => {
    expect(capacityOf(text)).toBe("invalid");
  });
});
