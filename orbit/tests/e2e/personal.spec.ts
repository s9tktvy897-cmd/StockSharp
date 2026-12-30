import { expect, test } from "@playwright/test";
import { mockMarket } from "./fixtures";
import { SIZES, type Size, command, expectFits, expectNoProblems, login, open, shoot } from "./helpers";
import type { Page } from "@playwright/test";

expectNoProblems();

async function buy(page: Page, symbol: string, quantity: string, price: string) {
  await page.getByLabel("Symbool", { exact: true }).fill(symbol);
  await page.getByLabel("Aantal", { exact: true }).fill(quantity);
  await page.getByLabel("Prijs per stuk").fill(price);
  await page.getByRole("button", { name: "Opslaan" }).click();
  await expect(page.locator(".form-error")).toHaveText("");
}

test("portfolio: euros with the rate of the ECB, and the effect of the dollar apart", async ({ page }) => {
  await mockMarket(page);
  await login(page, "/portefeuille");
  await expect(page.getByLabel("Dollar per euro")).toHaveAttribute("placeholder", "1,2500");
  // 10 at $ 80 when a euro was $ 1.25: 640 euro. Now 10 at $ 100 with $ 1.00: 1000 euro. Price 200, dollar 160.
  await buy(page, "NVDA", "10", "80");
  const row = page.locator("tbody tr", { hasText: "NVDA" }).first();
  const cells = (await row.locator("td").allTextContents()).map((t) => t.trim());
  expect(cells).toEqual(["10", "80,00", "100,00", "1.000,00", "1.000,00", "200,00", "200,00", "+25,00%", "360,00", "200,00", "160,00", "0,00"]);
  await buy(page, "SPY", "1", "500");
  await expect(page.locator(".totals")).toContainText("€ 1.600,00");
  await expect(page.locator(".shares").first()).toContainText("62,5%");
  await expect(page.locator(".shares").nth(1)).toContainText("Technologie");
  await expect(page.locator(".matrix td")).toHaveCount(4);
});

test("world: a place in the list turns the globe and shows its news", async ({ page }) => {
  await mockMarket(page);
  await login(page, "/wereld");
  await expect(page.locator(".world-news li")).toHaveCount(4);
  await page.getByRole("button", { name: "Stilzetten" }).click();
  await page.getByRole("button", { name: "Sydney, Australia", exact: true }).click();
  await expect(page.locator(".world-news li")).toHaveCount(1);
  // The chosen place turns to the middle, so a click just there finds it again.
  await page.waitForTimeout(1200);
  await page.getByRole("button", { name: "Alles tonen" }).click();
  const globe = (await page.getByRole("img", { name: "Wereldbol" }).boundingBox())!;
  await page.mouse.click(globe.x + globe.width / 2, globe.y + globe.height / 2);
  await expect(page.locator(".spot")).toContainText("Sydney");
  // A colour in the legend leaves only that subject.
  await page.getByRole("button", { name: /^Conflict/ }).click();
  await expect(page.locator(".world-news li")).toHaveCount(0);
  await page.getByRole("button", { name: /^Handel/ }).click();
  await expect(page.locator(".world-news li")).toHaveCount(1);
  await page.getByRole("button", { name: /^Handel/ }).click();
  await page.getByRole("button", { name: "Europa" }).click();
  await expect(page.locator(".callout").first()).toContainText("Wereldbericht");
  await expect(page.locator(".exchange-list")).toContainText("Amsterdam");
  // The part of the world, the country and a word all narrow the list.
  await expect(page.locator(".world-news li")).toHaveCount(2);
  await page.getByRole("button", { name: "Grootste eerst" }).click();
  await expect(page.locator(".world-news li").first()).toContainText("3 sites");
  await page.getByRole("button", { name: "Filters wissen" }).click();
  await page.getByRole("combobox", { name: "Land" }).selectOption("India");
  await expect(page.locator(".world-news li")).toHaveCount(1);
  await page.getByRole("combobox", { name: "Land" }).selectOption("");
  await page.getByRole("searchbox", { name: "Zoeken in wereldnieuws" }).fill("sydney");
  await expect(page.locator(".world-news li")).toHaveCount(1);
});

test("world: without the news source the globe still works", async ({ page }) => {
  await mockMarket(page);
  await page.route("**/api/world", (r) => r.fulfill({ status: 503, json: { error: "SOURCE_DOWN", message: "GDELT is nu niet bereikbaar." } }));
  await login(page, "/wereld");
  await expect(page.getByText("De rest van de app werkt gewoon")).toBeVisible();
  await expect(page.getByRole("img", { name: "Wereldbol" })).toBeVisible();
});

for (const size of Object.keys(SIZES) as Size[])
  test(`portfolio and world fit on ${size}`, async ({ browser }) => {
    const page = await open(browser, size);
    await mockMarket(page);
    await login(page, "/portefeuille");
    for (const [s, q, p] of [["NVDA", "10", "80"], ["AAPL", "5", "210"], ["SPY", "1", "500"]] as const) await buy(page, s, q, p);
    await page.waitForTimeout(400);
    await expectFits(page);
    await shoot(page, `${size}-portefeuille`);
    await command(page, "WERELD");
    await page.waitForTimeout(600);
    await expectFits(page);
    await shoot(page, `${size}-wereld`);
    await page.close();
  });
