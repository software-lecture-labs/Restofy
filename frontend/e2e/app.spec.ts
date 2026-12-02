import { expect, test, type Page } from "@playwright/test";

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

async function openTableScreen(page: Page, baseURL: string, locale: "tr" | "en") {
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  await page.context().addCookies([{ name: "locale", value: locale, url: baseURL }]);
  await page.route("**/api/v1/auth/session", route => route.fulfill({
    json: { status: "AUTHENTICATED", role: "ADMIN", idleExpiresAt: expiresAt, absoluteExpiresAt: expiresAt },
  }));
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
