import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/lib/api";
import type { QrCode } from "../model/qr-code";

const api = vi.hoisted(() => ({
  createQrCode: vi.fn(),
  rotateQrCode: vi.fn(),
  setQrCodeActive: vi.fn(),
  readQrImage: vi.fn(),
}));
const browser = vi.hoisted(() => ({ saveFile: vi.fn() }));
vi.mock("../api/tables-api", () => api);
vi.mock("@/shared/lib/browser/save-file", () => browser);

import { qrChanges } from "./use-qr-changes";

const code: QrCode = { id: "q1", status: "active", version: 2 };
const fresh: QrCode = { id: "q2", status: "active", version: 0 };
const codes = { put: vi.fn(), refresh: vi.fn() };
const tables = { refresh: vi.fn() };
const { create, rotate, setActive, readImage, download } = qrChanges({ codes, tables });

beforeEach(() => {
  for (const mock of [...Object.values(api), browser.saveFile, ...Object.values(codes), ...Object.values(tables)])
    mock.mockReset();
  codes.refresh.mockResolvedValue(undefined);
  tables.refresh.mockResolvedValue({});
});

describe("a QR code", () => {
  it("is shown once the service created it", async () => {
    api.createQrCode.mockResolvedValue(fresh);
    expect(await create("t1")).toBeUndefined();
    expect(api.createQrCode).toHaveBeenCalledWith("t1");
    expect(codes.put).toHaveBeenCalledWith("t1", fresh);
  });

  it("is replaced by the new one once the service made it", async () => {
    api.rotateQrCode.mockResolvedValue(fresh);
    expect(await rotate("t1", code)).toBeUndefined();
    expect(api.rotateQrCode).toHaveBeenCalledWith("t1", code);
    expect(codes.put).toHaveBeenCalledWith("t1", fresh);
  });

  it("is switched as the service answered", async () => {
    const off = { ...code, status: "inactive", version: 3 } as const;
    api.setQrCodeActive.mockResolvedValue(off);
    expect(await setActive("t1", code, false)).toBeUndefined();
    expect(api.setQrCodeActive).toHaveBeenCalledWith("t1", code, false);
    expect(codes.put).toHaveBeenCalledWith("t1", off);
  });

  it("is read again with its table, never sent again, when the answer got lost", async () => {
    api.rotateQrCode.mockRejectedValue(new ApiError(0));
    expect(await rotate("t1", code)).toEqual({ kind: "offline" });
    expect(api.rotateQrCode).toHaveBeenCalledTimes(1);
    expect(codes.put).not.toHaveBeenCalled();
    expect(codes.refresh).toHaveBeenCalledWith("t1");
    expect(tables.refresh).toHaveBeenCalledWith("t1");
  });

  it("is shown as it is now when the service refused the change", async () => {
    api.createQrCode.mockRejectedValue(new ApiError(409));
    expect(await create("t1")).toEqual({ kind: "conflict" });
    expect(codes.refresh).toHaveBeenCalledWith("t1");
  });

  it("is left alone when the person may not change it", async () => {
    api.setQrCodeActive.mockRejectedValue(new ApiError(403));
    expect(await setActive("t1", code, true)).toEqual({ kind: "forbidden" });
    expect(codes.refresh).not.toHaveBeenCalled();
  });
});

describe("the image of a QR code", () => {
  const file = new Blob(["png"], { type: "image/png" });

  it("is read to be shown", async () => {
    api.readQrImage.mockResolvedValue(file);
    expect(await readImage("t1", code)).toEqual({ file });
    expect(api.readQrImage).toHaveBeenCalledWith("t1", code, "image");
  });

  it("is saved under the given name", async () => {
    api.readQrImage.mockResolvedValue(file);
    expect(await download("t1", code, "masa-1-qr.png")).toBeUndefined();
    expect(api.readQrImage).toHaveBeenCalledWith("t1", code, "download");
    expect(browser.saveFile).toHaveBeenCalledWith(file, "masa-1-qr.png");
  });

  it("leads to the code being read again when the code is no longer valid", async () => {
    api.readQrImage.mockRejectedValue(new ApiError(409));
    expect(await readImage("t1", code)).toEqual({ problem: { kind: "conflict" } });
    expect(await download("t1", code, "masa-1-qr.png")).toEqual({ kind: "conflict" });
    expect(browser.saveFile).not.toHaveBeenCalled();
    expect(codes.refresh).toHaveBeenCalledTimes(2);
  });
});
