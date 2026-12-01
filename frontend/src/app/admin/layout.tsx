import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AdminShell } from "@/features/admin";
import { StaffGate } from "@/features/auth";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

/** Only the frame of the panel. Who may read or change what is decided by the backend services, never here. */
export default function AdminLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <AdminShell>
      <StaffGate>{children}</StaffGate>
    </AdminShell>
  );
}
