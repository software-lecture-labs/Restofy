import type { ReactNode } from "react";
import { AdminPage } from "@/features/admin";
import { WaiterPanel } from "@/features/waiter";

/** The waiter's screens share one board, so it stays loaded while the person moves between them. */
export default function AdminWaiterLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <AdminPage section="waiter">
      <WaiterPanel>{children}</WaiterPanel>
    </AdminPage>
  );
}
