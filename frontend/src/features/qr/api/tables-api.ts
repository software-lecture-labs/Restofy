import { withStaffSession } from "@/features/auth";
import { apiFile, apiRequest } from "@/shared/lib/api";
import { shownQrCode, toQrCode, type QrCode, type QrCodeResponse } from "../model/qr-code";
import { toTable, type Table, type TableResponse, type TableValues } from "../model/table";

const tables = "/api/v1/qr/tables";

const pathOf = (id: string) => `${tables}/${encodeURIComponent(id)}`;
const codesOf = (tableId: string) => `${pathOf(tableId)}/qr-codes`;
const codePathOf = (tableId: string, { id }: QrCode) => `${codesOf(tableId)}/${encodeURIComponent(id)}`;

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
  totalPages: number;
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

/**
 * Reads the QR code a table shows. Its codes come newest first and the one in use may be behind any number of revoked
 * ones, so the pages are read until it is found or there are no more. Only an administrator may ask.
 */
export async function readQrCode(tableId: string): Promise<QrCode | null> {
  const codes: QrCodeResponse[] = [];
  let page = 0;
  let answer: QrCodePage;
  do {
    const path = `${codesOf(tableId)}?page=${page}&size=100`;
    answer = await withStaffSession(() => apiRequest<QrCodePage>(path));
    codes.push(...answer.items);
    page += 1;
  } while (page < answer.totalPages && !codes.some(({ status }) => status === "ACTIVE"));
  return shownQrCode(codes);
}

/** Gives a table a new code. The service refuses while the table is passive or already has one in use. */
export async function createQrCode(tableId: string): Promise<QrCode> {
  const path = codesOf(tableId);
  return toQrCode(await withStaffSession(() => apiRequest<QrCodeResponse>(path, { method: "POST" })));
}

/** Replaces the code in use by a new one; the printed one stops working, open sessions go on. */
export async function rotateQrCode(tableId: string, code: QrCode): Promise<QrCode> {
  const path = `${codePathOf(tableId, code)}/rotate`;
  const body = { version: code.version };
  return toQrCode(await withStaffSession(() => apiRequest<QrCodeResponse>(path, { method: "POST", body })));
}

/** Switches a code off or on again from the state the person saw. */
export async function setQrCodeActive(tableId: string, code: QrCode, isActive: boolean): Promise<QrCode> {
  const path = `${codePathOf(tableId, code)}/active`;
  const body = { isActive, version: code.version };
  return toQrCode(await withStaffSession(() => apiRequest<QrCodeResponse>(path, { method: "PATCH", body })));
}

/** The printable image of a code, to look at or to save. */
export async function readQrImage(tableId: string, code: QrCode, use: "image" | "download"): Promise<Blob> {
  const path = `${codePathOf(tableId, code)}/${use}`;
  return withStaffSession(() => apiFile(path));
}

/**
 * Archives a table from the state the person saw: its past stays, its codes are revoked and its number is free again.
 * The service refuses while a session is open or the table is being cleaned.
 */
export async function archiveTable({ id, version }: Table): Promise<void> {
  await withStaffSession(() => apiRequest(`${pathOf(id)}?version=${version}`, { method: "DELETE" }));
}
