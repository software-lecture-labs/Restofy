import { withStaffSession } from "@/features/auth";
import { apiRequest } from "@/shared/lib/api";
import { shownQrCode, type QrCode, type QrCodeResponse } from "../model/qr-code";
import { toTable, type Table, type TableResponse } from "../model/table";

const tables = "/api/v1/qr/tables";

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

/** Reads the QR code a table shows. Only an administrator may ask. */
export async function readQrCode(tableId: string): Promise<QrCode | null> {
  const path = `${tables}/${encodeURIComponent(tableId)}/qr-codes?page=0&size=20`;
  const { items } = await withStaffSession(() => apiRequest<QrCodePage>(path));
  return shownQrCode(items);
}
