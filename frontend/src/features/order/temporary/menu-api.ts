import { guestRequest } from "@/shared/lib/api";

/** TEMPORARY (see README.md). The public menu card as the Menu service answers it; only what the stub shows. */
export type MenuCard = {
  id: string;
  name: string;
  summary: string | null;
  /** Major units (13.00), unlike the Order service's minor units. Display only. */
  basePrice: number | null;
  currency: string | null;
  availability: string;
  canOrder: boolean;
};

type MenuPage = { items: MenuCard[] };

/** The Menu service only answers for the restaurant of the browser's verified QR guest session. */
export function listMenuProducts(restaurantId: string): Promise<MenuCard[]> {
  return guestRequest<MenuPage>(`/api/v1/menu/public/restaurants/${restaurantId}/products?size=50`).then(
    (page) => page.items,
  );
}

export type OpenedSession = {
  tableSession: { restaurantId: string };
  csrfToken: string;
};

/** Opens (or joins) the table session for a scanned QR token. The guest credential comes back only as an HttpOnly cookie. */
export function openTableSession(qrToken: string): Promise<OpenedSession> {
  return guestRequest<OpenedSession>("/api/v1/qr/table-sessions/open", {
    method: "POST",
    body: { qrToken },
    withoutCsrf: true,
  });
}
