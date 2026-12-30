import { expect, test } from "@playwright/test";
import { mockMarket } from "./fixtures";
import { SIZES, type Size, command, expectFits, expectNoProblems, login, open, shoot } from "./helpers";

expectNoProblems();

test("funds: choose, search, filter and go to the share", async ({ page }) => {
  await mockMarket(page);
  await login(page, "/?s=SPY");
  await command(page, "HFS");
  const panel = page.locator('[data-panel="posities"]');
  await expect(panel).toContainText("Berkshire Hathaway");
  await expect(panel).toContainText("+25,0%");
  await panel.getByRole("button", { name: "Nieuw" }).click();
  await expect(panel.locator("tbody tr")).toHaveCount(1);
  await panel.getByRole("button", { name: "Verkocht" }).click();
  await expect(panel.locator("tbody")).toContainText("MICROSOFT");
  await page.getByLabel("Zoek een fonds").fill("test");
  await page.getByRole("button", { name: "Testfonds Kapitaal" }).click();
  await expect(panel.getByRole("heading", { level: 2 })).toHaveText("Testfonds Kapitaal");
  await panel.locator("tbody").getByRole("button", { name: "NVDA" }).click();
  await expect(page.getByRole("tab", { name: "Insiders en fondsen" })).toHaveAttribute("aria-selected", "true");
});

test("takeovers: the list fills itself and shows the room up to the offer", async ({ page }) => {
  await mockMarket(page);
  await login(page, "/?s=NVDA");
  await command(page, "MARB");
  const panel = page.locator('[data-panel="overnames"]');
  await expect(panel.locator("tbody tr")).toHaveCount(3);
  await expect(panel.locator("tbody tr").first()).toContainText("+10,0%");
  await expect(panel.locator("tbody tr").first()).toContainText(/LIVE|VERTRAAGD|SLOTKOERS/);
  await expect(panel.locator("tbody tr", { hasText: "plus aandelen" }).locator("b").last()).toHaveText("–");
  await expect(panel.locator(".chips")).toContainText("XLK");
});

test("macro: trade, debt, commodities, and a bond that is worked out", async ({ page }) => {
  await mockMarket(page);
  await login(page, "/?s=NVDA");
  await command(page, "MACRO");
  await expect(page.locator('[data-panel="handel"]')).toContainText("Europese Unie");
  await expect(page.locator('[data-panel="staatsschuld"]')).toContainText("45%");
  await expect(page.locator('[data-panel="grondstoffen"]')).toContainText("USO");
  await expect(page.locator('[data-panel="onrust"]')).toContainText("geen paniek");
  const bond = page.locator('[data-panel="obligatie"]');
  await bond.getByLabel("Koers, per 100").fill("100");
  await bond.getByLabel("Rente per jaar in %").fill("6");
  await expect(bond.locator("dd").first()).toHaveText("6,00%");
  await expect(bond).toContainText("bp");
  await bond.getByLabel("Koers, per 100").fill("x");
  await expect(bond.getByRole("status")).toBeVisible();
});

test("satellite: choose an area, see how hot it is, and change the picture", async ({ page }) => {
  await mockMarket(page);
  const asked: string[] = [];
  page.on("request", (r) => { if (r.url().includes("gibs.earthdata")) asked.push(r.url()); });
  await login(page, "/?s=NVDA");
  await command(page, "SATELLIET");
  const list = page.getByRole("region", { name: "Gebieden" });
  await expect(list.locator("li")).toHaveCount(17);
  await list.getByRole("button", { name: /Perzische Golf/ }).click();
  const detail = page.getByRole("region", { name: "Perzische Golf" });
  await expect(detail).toContainText("+70%");
  await expect(detail).toContainText("25°15'N 51°32'O");
  await expect.poll(() => asked.some((u) => u.includes("/2027-01-09/"))).toBe(true);
  await page.getByRole("button", { name: "Satelliet", exact: true }).last().click();
  await expect.poll(() => asked.some((u) => u.includes("TrueColor/default/2027-01-11/"))).toBe(true);
  await list.getByRole("button", { name: /Irak/ }).click();
  await expect(page.getByRole("region", { name: "Irak" })).toContainText("2 dagen");
  await page.getByRole("button", { name: "BNO" }).click();
  await expect(page).toHaveURL(/s=BNO/);
});

test("satellite: on a phone the figures of an area are under the map", async ({ browser }) => {
  const page = await open(browser, "telefoon");
  await mockMarket(page);
  await login(page, "/satelliet");
  await page.getByRole("button", { name: /Nigerdelta/ }).click();
  await expect(page.getByRole("region", { name: "Nigerdelta" }).getByRole("heading", { level: 2 })).toBeInViewport();
  await page.waitForTimeout(800);
  await shoot(page, "telefoon-gebied");
  await page.close();
});

test("energy: a row fills the charts, and without electricity the passengers stay", async ({ page }) => {
  await mockMarket(page);
  await login(page, "/?s=NVDA");
  await command(page, "STROOM");
  const table = page.locator('[data-panel="energie-tabel"]');
  await expect(table.locator("tbody tr")).toHaveCount(11);
  await table.getByRole("button", { name: "Texas (ERCOT)" }).click();
  await expect(page.locator('[data-panel="energie-jaren"] h2')).toHaveText("Texas (ERCOT)");
  await page.locator('[data-panel="energie-jaren"]').getByRole("button", { name: "28 dagen" }).click();
  await page.locator(".hour-grid i").nth(30).hover();
  await expect(page.locator('[data-panel="energie-uren"]')).toContainText("jouw tijd");
  await expect(page.locator('[data-panel="energie-vliegen"]')).toContainText("11 jan 2027");
});

test("energy: without electricity the passengers stay, with the reason", async ({ page }) => {
  await mockMarket(page);
  await page.route("**/api/energy", (r) => r.fulfill({ json: { start: "2025-01-01", series: [{ id: "TSA", values: Array.from({ length: 700 }, () => 2_000_000) }], problems: ["De EIA laat onze server er nu niet in."], fetchedAt: Date.now() } }));
  await login(page, "/energie");
  const table = page.locator('[data-panel="energie-tabel"]');
  await expect(table).toContainText("laat onze server er nu niet in");
  await expect(table.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator('[data-panel="energie-uren"]')).toHaveCount(0);
});

test("relations: the map leads from one company to the next", async ({ page }) => {
  await mockMarket(page);
  await login(page, "/?s=NVDA");
  await command(page, "NVDA RMAP");
  const map = page.getByRole("group", { name: "Verbanden van NVDA" });
  await expect(map.getByRole("button", { name: "AAPL, leveranciers" })).toBeVisible();
  await expect(map.getByRole("button")).toHaveCount(3);
  await map.getByRole("button", { name: "MSFT, klanten" }).click();
  await expect(page.getByRole("group", { name: "Verbanden van MSFT" })).toBeVisible();
});

test("live tab: blocks and the minutes that moved the price", async ({ page }) => {
  await mockMarket(page);
  await login(page, "/?s=NVDA");
  await command(page, "NVDA MBTR");
  await expect(page.locator(".detail")).toContainText("Buiten de beurs");
  await expect(page.locator(".detail")).toContainText("Minuten met de meeste invloed");
});

test("terms: search, and go to the place of the figure", async ({ page }) => {
  await mockMarket(page);
  await login(page, "/?s=NVDA");
  await command(page, "FLDS");
  await page.getByLabel("Zoek een begrip").fill("handelstekort");
  await expect(page.locator(".glossary dl > div")).toHaveCount(1);
  await page.getByRole("button", { name: "Bekijk bij Macro" }).click();
  await expect(page.locator('[data-panel="handel"]')).toBeVisible();
});

test("figures are kept for the next visit, without prices, and gone after leaving", async ({ page }) => {
  await mockMarket(page);
  await login(page, "/?s=NVDA");
  await command(page, "MACRO");
  await expect(page.locator('[data-panel="handel"]')).toContainText("Mexico");
  await page.clock.fastForward(61_000);
  const kept = () => page.evaluate(() => localStorage.getItem("orbit-figures-v1") ?? "");
  await expect.poll(kept).toContain("economy");
  expect(await kept()).not.toContain('"candles"');
  await command(page, "INSTELLINGEN");
  page.on("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: "Uitloggen" }).click();
  await expect(page.getByLabel(/wachtwoord/i)).toBeVisible();
  expect(await kept()).toBe("");
});

for (const size of Object.keys(SIZES) as Size[])
  test(`new screens fit on ${size}`, async ({ browser }) => {
    const page = await open(browser, size);
    await mockMarket(page);
    await login(page, "/?s=NVDA");
    for (const screen of ["NVDA RELATIES", "MACRO", "SATELLIET", "ENERGIE", "FONDSEN", "OVERNAMES", "BEGRIPPEN"]) {
      await command(page, screen);
      await expect(page.locator("main :is(.panel, .satellite):visible").first()).toBeVisible();
      await page.waitForTimeout(400);
      await expectFits(page);
      await shoot(page, `${size}-${screen}`);
    }
    await page.close();
  });
