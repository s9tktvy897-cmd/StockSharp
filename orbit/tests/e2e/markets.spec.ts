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
    for (const screen of ["NVDA RELATIES", "MACRO", "FONDSEN", "OVERNAMES", "BEGRIPPEN"]) {
      await command(page, screen);
      await expect(page.locator("main .panel:visible").first()).toBeVisible();
      await page.waitForTimeout(400);
      await expectFits(page);
      await shoot(page, `${size}-${screen}`);
    }
    await page.close();
  });
