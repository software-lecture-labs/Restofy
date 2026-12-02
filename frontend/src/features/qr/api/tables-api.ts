import { withStaffSession } from "@/features/auth";
import { apiRequest } from "@/shared/lib/api";
import { shownQrCode, type QrCode, type QrCodeResponse } from "../model/qr-code";
import { toTable, type Table, type TableResponse, type TableValues } from "../model/table";

const tables = "/api/v1/qr/tables";

const pathOf = (id: string) => `${tables}/${encodeURIComponent(id)}`;

const toRequest = ({ number, name, capacity }: TableValues) => ({
  tableNumber: number,
  displayName: name || null,
  capacity,
});

interface TablePage {
  content: TableResponse[];
  totalPages: number;
}

interface QrCodePage {
  items: QrCodeResponse[];
}

/** Reads all tables of the restaurant, one page after the other. */
export async function listTables(): Promise<Table[]> {
  const found = new Map<string, Table>();
  let page = 0;
  let answer: TablePage;
  do {
    const path = `${tables}?page=${page}&size=100&sort=tableNumber&direction=asc`;
    answer = await withStaffSession(() => apiRequest<TablePage>(path));
    // A table added meanwhile moves the others to the next page; each one is still shown once.
    for (const response of answer.content) found.set(response.id, toTable(response));
    page += 1;
  } while (page < answer.totalPages);
  return [...found.values()];
}

export async function readTable(id: string): Promise<Table> {
  return toTable(await withStaffSession(() => apiRequest<TableResponse>(pathOf(id))));
}

export async function createTable(values: TableValues): Promise<Table> {
  const body = toRequest(values);
  return toTable(await withStaffSession(() => apiRequest<TableResponse>(tables, { method: "POST", body })));
}

/** Changes a table from the state the person saw; the service refuses when it has changed since. */
export async function updateTable({ id, version }: Table, values: TableValues): Promise<Table> {
  const body = { ...toRequest(values), version };
  return toTable(await withStaffSession(() => apiRequest<TableResponse>(pathOf(id), { method: "PUT", body })));
}

/** Takes a table into or out of use. The service refuses while people sit at it or it is being cleaned. */
export async function setTableActive({ id, version }: Table, isActive: boolean): Promise<Table> {
  const path = `${pathOf(id)}/active`;
  const body = { isActive, version };
  return toTable(await withStaffSession(() => apiRequest<TableResponse>(path, { method: "PATCH", body })));
}

/** Reads the QR code a table shows. Only an administrator may ask. */
export async function readQrCode(tableId: string): Promise<QrCode | null> {
  const path = `${pathOf(tableId)}/qr-codes?page=0&size=20`;
  const { items } = await withStaffSession(() => apiRequest<QrCodePage>(path));
  return shownQrCode(items);
}
