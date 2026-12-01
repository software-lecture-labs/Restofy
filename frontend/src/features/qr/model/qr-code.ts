/** A QR code as the QR service lists it. The secret inside the code is never part of it. */
export interface QrCodeResponse {
  id: string;
  status: "ACTIVE" | "INACTIVE" | "REVOKED";
  version: number;
}

export interface QrCode {
  id: string;
  status: "active" | "inactive";
  version: number;
}

/** Picks the code a table shows from its codes, newest first: the one in use, else one that can be switched on. */
export function shownQrCode(codes: readonly QrCodeResponse[]): QrCode | null {
  const code =
    codes.find(({ status }) => status === "ACTIVE") ?? codes.find(({ status }) => status === "INACTIVE");
  if (!code) return null;
  return { id: code.id, status: code.status === "ACTIVE" ? "active" : "inactive", version: code.version };
}
