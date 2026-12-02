import { expect, test } from "@playwright/test";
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
