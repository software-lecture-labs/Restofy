import { describe, expect, it } from "vitest";
import { shownQrCode, type QrCodeResponse } from "./qr-code";

const code = (id: string, status: QrCodeResponse["status"]): QrCodeResponse => ({ id, status, version: 1 });

describe("shownQrCode", () => {
  it("prefers the code people can scan", () => {
    expect(shownQrCode([code("new", "INACTIVE"), code("old", "ACTIVE")])).toEqual({
      id: "old",
      status: "active",
      version: 1,
    });
  });

  it("otherwise shows the newest one that can be switched on again", () => {
    const codes = [code("a", "REVOKED"), code("b", "INACTIVE"), code("c", "INACTIVE")];
    expect(shownQrCode(codes)).toMatchObject({ id: "b", status: "inactive" });
  });

  it("has nothing to show when every code was revoked", () => {
    expect(shownQrCode([code("a", "REVOKED")])).toBeNull();
    expect(shownQrCode([])).toBeNull();
  });

  it("keeps only what the screen shows", () => {
    const answered = { ...code("a", "ACTIVE"), qrToken: "not-for-the-screen" };
    expect(Object.keys(shownQrCode([answered]) ?? {}).sort()).toEqual(["id", "status", "version"]);
  });
});
