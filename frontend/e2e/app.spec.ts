import { expect, test, type Page } from "@playwright/test";
import { card, detail } from "../src/features/menu/testing/fixtures";
import { cart, emptyCart, orderDetail, placedOrder } from "../test/order-fixtures";

for (const { name, cookie, language } of [
  { name: "default locale is Turkish", cookie: undefined, language: "tr" },
  { name: "Turkish cookie renders Turkish", cookie: "tr", language: "tr" },
  { name: "English cookie renders English", cookie: "en", language: "en" },
  { name: "unsupported locale falls back to Turkish", cookie: "invalid", language: "tr" },
]) {
  test(name, async ({ page, context, baseURL }) => {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    if (cookie) {
      await context.addCookies([{ name: "locale", value: cookie, url: baseURL!, httpOnly: true, sameSite: "Lax" }]);
    }
    const response = await page.goto("/");
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle("Restofy");
    await expect(page.locator("html")).toHaveAttribute("lang", language);
    await page.waitForLoadState("networkidle");
    expect(errors).toEqual([]);
  });
}

test("English locale is preserved after reload", async ({ context, page, baseURL }) => {
  await context.addCookies([{ name: "locale", value: "en", url: baseURL!, httpOnly: true, sameSite: "Lax" }]);
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  const response = await page.reload();
  expect(response?.status()).toBe(200);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});

test("Kitchen V1 sections render in a mobile browser with dark theme and Turkish labels", async ({ page, context, baseURL }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await context.addCookies([
    { name: "locale", value: "tr", url: baseURL! },
    { name: "theme", value: "dark", url: baseURL! },
  ]);
  const expiry = new Date(Date.now() + 3600_000).toISOString();
  const empty = { content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 };
  await page.route("**/api/v1/auth/session", route => route.fulfill({
    json: { status: "AUTHENTICATED", role: "KITCHEN", idleExpiresAt: expiry, absoluteExpiresAt: expiry },
  }));
  await page.route("**/api/v1/auth/csrf", route => route.fulfill({ json: { token: "browser-fixture" } }));
  await page.route("**/api/v1/auth/activity", route => route.fulfill({ status: 204 }));
  await page.route("**/api/v1/kitchen/orders?*", route => route.fulfill({ json: empty }));
  await page.route("**/api/v1/kitchen/order-cancellations/pending?*", route => route.fulfill({ json: empty }));
  await page.route("**/api/v1/kitchen/products?*", route => route.fulfill({ json: {
    ...empty, content: [{ productId: "22222222-2222-4222-8222-222222222222", productName: "Ayran",
      status: "AVAILABLE", reasonCode: null, reasonText: null, changedAt: new Date().toISOString(),
      version: 0, published: true }], totalElements: 1, totalPages: 1,
  } }));
  await page.route("**/api/v1/kitchen/waste?*", route => route.fulfill({ json: empty }));
  await page.route("**/api/v1/kitchen/reports/daily?*", route => route.fulfill({ json: {
    date: "2026-12-02", timeZone: "Europe/Istanbul", dayComplete: false,
    orders: { received: 0, currentStatusOfReceived: { waiting: 0, preparing: 0, ready: 0, cancelled: 0 },
      duringDay: { becameReady: 0, cancelled: 0 } },
    waste: { totalQuantity: 0, recordCount: 0, byReason: [] },
  } }));

  await page.goto("/admin/kitchen");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByText(/Bekleyen ya da hazırlanan sipariş yok/)).toBeVisible();
  await page.getByRole("button", { name: "Bekleyen iptaller" }).click();
  await expect(page.getByText("Bekleyen talep yok")).toBeVisible();
  await page.getByRole("button", { name: "Ürünler" }).click();
  await expect(page.getByRole("heading", { name: "Ayran" })).toBeVisible();
  await page.getByRole("button", { name: "Fire kayıtları" }).click();
  await expect(page.getByRole("heading", { name: "Yeni fire kaydı" })).toBeVisible();
  await page.getByRole("button", { name: "Günlük rapor" }).click();
  await expect(page.getByText("Alınan sipariş")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

async function openTableScreen(page: Page, baseURL: string, locale: "tr" | "en") {
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  await page.context().addCookies([{ name: "locale", value: locale, url: baseURL }]);
  await page.route("**/api/v1/auth/session", route => route.fulfill({
    json: { status: "AUTHENTICATED", role: "ADMIN", idleExpiresAt: expiresAt, absoluteExpiresAt: expiresAt },
  }));
  await page.route("**/api/v1/auth/csrf", route => route.fulfill({ json: { token: "browser-fixture" } }));
  await page.route("**/api/v1/auth/activity", route => route.fulfill({ status: 204 }));
  await page.route("**/api/v1/qr/tables?*", route => route.fulfill({
    json: {
      content: [
        { id: "table-1", tableNumber: "1", displayName: null, capacity: 4, operationalStatus: "AVAILABLE", isActive: true, version: 0 },
        { id: "table-2", tableNumber: "2", displayName: null, capacity: 4, operationalStatus: "DISABLED", isActive: false, version: 0 },
      ],
      totalPages: 1,
    },
  }));
  await page.route("**/api/v1/qr/tables/*/qr-codes?*", route => route.fulfill({
    json: { items: [], totalPages: 1 },
  }));
  await page.goto("/admin/tables");
}

for (const { locale, inactive, list } of [
  { locale: "tr", inactive: "Pasif", list: "Liste görünümü" },
  { locale: "en", inactive: "Inactive", list: "List" },
] as const) {
  test(`table filter and view buttons stay separate at 320px in ${locale}`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await openTableScreen(page, baseURL!, locale);

    const listView = page.getByRole("button", { name: list, exact: true });
    await listView.click();
    const inactiveFilter = page.getByRole("button", { name: inactive, exact: true });
    const bounds = (await inactiveFilter.boundingBox())!;
    await inactiveFilter.click({ position: { x: bounds.width - 2, y: bounds.height / 2 } });
    await expect(inactiveFilter).toHaveAttribute("aria-pressed", "true");
    await expect(listView).toHaveAttribute("aria-pressed", "true");
  });
}

test("table action menu keeps a semantic list without bullets in forced colors", async ({ page, baseURL }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await openTableScreen(page, baseURL!, "en");

  await page.getByRole("button", { name: /More actions/ }).first().click();
  const menu = page.getByRole("list").and(page.locator("ul[id]"));
  const item = menu.getByRole("listitem").first();
  await expect(item).toBeVisible();
  await expect.poll(() => item.evaluate(node => getComputedStyle(node, "::marker").content)).toBe("none");
});

test("a QR guest can go from the restaurant menu to order tracking", async ({ page, context, baseURL }) => {
  const restaurant = "22222222-2222-4222-8222-222222222222";
  const token = "a".repeat(43);
  const proof = "b".repeat(43);
  const product = card({ imageUrl: null });
  const order = placedOrder();
  let basket = emptyCart();
  let proofLookups = 0;

  await context.addCookies([{ name: "theme", value: "dark", url: baseURL! }]);

  await page.route("**/api/v1/qr/table-sessions/open", async (route) => {
    expect(route.request().postDataJSON()).toEqual({ qrToken: token });
    await route.fulfill({
      status: 201,
      headers: { "Set-Cookie": "restofy_guest=browser-fixture; Path=/api/v1; HttpOnly; SameSite=Lax" },
      json: { tableSession: { restaurantId: restaurant }, csrfToken: proof },
    });
  });
  await page.route("**/api/v1/qr/guest-sessions/csrf", (route) => {
    proofLookups++;
    return route.fulfill({ json: { csrfToken: proof } });
  });
  await page.route("**/api/v1/qr/guest-sessions/activity", (route) => route.fulfill({ status: 204 }));

  const catalog = `**/api/v1/menu/public/restaurants/${restaurant}`;
  await page.route(`${catalog}/categories`, (route) => route.fulfill({ json: { categories: [] } }));
  await page.route(/\/api\/v1\/menu\/public\/restaurants\/[^/]+\/products\?/, (route) =>
    route.fulfill({ json: { items: [product], page: 0, size: 12, totalElements: 1, totalPages: 1 } }),
  );
  await page.route(`${catalog}/products/${product.id}`, (route) =>
    route.fulfill({ json: detail({ imageUrl: null }) }),
  );
  await page.route("**/api/v1/carts/current", (route) => route.fulfill({ json: basket }));
  await page.route("**/api/v1/carts/current/items", async (route) => {
    const request = route.request();
    expect(await request.headerValue("cookie")).toContain("restofy_guest=browser-fixture");
    expect(await request.headerValue("x-guest-csrf")).toBe(proof);
    expect(await request.headerValue("idempotency-key")).toBeTruthy();
    expect(request.postDataJSON()).toEqual({ productId: product.id, quantity: 2, removedIngredientIds: [], extras: [] });
    basket = cart();
    await route.fulfill({ json: basket });
  });
  await page.route("**/api/v1/orders", async (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ expectedCartVersion: 3, expectedTotalMinor: 2600 });
    basket = emptyCart();
    await route.fulfill({ status: 201, json: order });
  });
  await page.route(`**/api/v1/orders/${order.orderId}`, (route) => route.fulfill({ json: orderDetail() }));
  await page.route(`**/api/v1/orders/${order.orderId}/history`, (route) =>
    route.fulfill({ json: { orderId: order.orderId, entries: [] } }),
  );
  await page.route(`**/api/v1/orders/${order.orderId}/cancellations`, (route) =>
    route.fulfill({ json: { orderId: order.orderId, cancellations: [] } }),
  );

  await page.goto(`/menu#token=${token}`);
  await expect(page).toHaveURL(new RegExp(`/menu/${restaurant}$`));
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByRole("link", { name: /Izgara Köfte/ }).click();
  const header = page.getByRole("banner");
  await expect(header.getByRole("link", { name: "Siparişlerim" })).toBeVisible();
  await page.getByRole("spinbutton", { name: "Ürün adedi" }).fill("2");
  await page.getByRole("button", { name: /sepete ekle/i }).click();
  await header.getByRole("link", { name: "Sepet, 2 ürün" }).click();
  await expect(page).toHaveURL(new RegExp(`/table/cart\\?menu=${restaurant}$`));
  expect(proofLookups).toBe(0);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await header.getByRole("button", { name: "Dil: English" }).click();
  await expect(page.getByRole("heading", { name: "Your cart", exact: true })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/table/cart\\?menu=${restaurant}$`));
  await header.getByRole("button", { name: "Language: Türkçe" }).click();
  await page.getByRole("button", { name: "Siparişi ver" }).click();
  await page.getByRole("link", { name: "Siparişi takip et" }).click();
  await expect(page.getByRole("heading", { name: `Sipariş ${order.orderNo}` })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(page.getByRole("heading", { name: `Sipariş ${order.orderNo}` })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByRole("link", { name: "Menü" }).click();
  await expect(page).toHaveURL(new RegExp(`/menu/${restaurant}$`));
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect((await context.cookies()).find(({ name }) => name === "theme")?.value).toBe("dark");
});
