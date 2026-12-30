import { expect, test } from "@playwright/test";
import { NOW, mockMarket } from "./fixtures";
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

test("energy: a row fills the charts", async ({ page }) => {
  await mockMarket(page);
  await login(page, "/?s=NVDA");
  await command(page, "STROOM");
  const table = page.locator('[data-panel="energie-tabel"]');
  await expect(table.locator("tbody tr")).toHaveCount(10);
  await table.getByRole("button", { name: "Texas (ERCOT)" }).click();
  await expect(page.locator('[data-panel="energie-jaren"] h2')).toHaveText("Texas (ERCOT)");
  await page.locator('[data-panel="energie-jaren"]').getByRole("button", { name: "28 dagen" }).click();
  await page.locator(".hour-grid i").nth(30).hover();
  await expect(page.locator('[data-panel="energie-uren"]')).toContainText("jouw tijd");
});

test("shares that move: rises and falls together, and how it turned out", async ({ page }) => {
  await mockMarket(page);
  await login(page, "/?s=NVDA");
  await command(page, "KANSEN");
  const panel = page.locator('[data-panel="kansen"]');
  await expect(panel).toContainText("ongeveer even vaak hard dalen");
  await expect(panel.locator(".movers li")).toHaveCount(10);
  await expect(panel.locator(".movers li").first()).toContainText("NVDA");
  await expect(panel.locator(".movers li").first()).toContainText("38%");
  await expect(panel.locator(".movers li").first()).toContainText("Cijfers 14-1");
  await panel.getByRole("button", { name: "Meeste volume" }).click();
  await expect(panel.locator(".movers li").first()).toContainText("6,5× normaal volume");
  await expect(page.locator('[data-panel="kansen-uitslag"]')).toContainText("45%");
  await panel.getByRole("button", { name: "AMD" }).click();
  await expect(page.locator(".detail")).toBeVisible();
});

test("live news: a report shows at once, and new results refresh the day", async ({ page }) => {
  const market = await mockMarket(page);
  let items: object[] = [];
  let next = { symbol: "NVDA", date: "2027-01-15", hour: "na", epsEstimate: 2, revenueEstimate: 1e9, quarter: 4, year: 2026, basis: { kind: "bedrijf", source: "GlobeNewswire", url: "https://example.com/", time: NOW } };
  const asked: string[] = [];
  await page.route("**/api/live?*", (r) => { asked.push(r.request().url()); return r.fulfill({ json: { items, tag: String(items.length), problems: [], checkedAt: NOW } }); });
  await page.route("**/api/company/NVDA/next*", (r) => { asked.push(r.request().url()); return r.fulfill({ json: { next } }); });
  await login(page, "/nieuws?s=NVDA");
  await page.clock.fastForward(2_000);
  await expect(page.locator(".live-check")).toContainText("Live, gekeken om");
  await command(page, "AGENDA");
  await expect(page.locator(".agenda [data-mine]")).toContainText("Bevestigd");
  await command(page, "NIEUWS");
  items = [{ id: "sec-1", time: NOW, title: "Testbedrijf NV: resultaten", summary: "", source: "SEC", url: "https://www.sec.gov/n", lang: "nl", symbols: ["NVDA"], results: true }];
  next = { ...next, date: "2027-01-20" };
  await page.clock.fastForward(21_000);
  await expect(page.locator(".news li").first()).toContainText("Testbedrijf NV: resultaten");
  await expect(page.locator(".headline")).toContainText("Testbedrijf NV: resultaten");
  await expect(page.locator(".toasts")).toContainText("NVDA: Testbedrijf NV: resultaten");
  await command(page, "AGENDA");
  await expect(page.locator(".agenda [data-mine]")).toHaveCount(1);
  await expect(page.locator(".agenda section", { hasText: "20 januari" })).toContainText("NVDA");
  await expect(page.locator(".toasts")).toContainText("kwartaalcijfers nu op 20-1 na sluiting, eerst 15-1 na sluiting");
  expect(asked.some((u) => u.includes("/next?after="))).toBe(true);
  expect(market.sockets.length).toBeGreaterThan(0);
});

test("agenda: an own share waits for the real day instead of showing the guess", async ({ page }) => {
  await mockMarket(page);
  let answer = () => {};
  const wait = new Promise<void>((done) => (answer = done));
  await page.route("**/api/company/NVDA/next*", async (r) => { await wait; await r.fallback(); });
  await login(page, "/agenda?s=NVDA");
  await expect(page.locator('[data-panel="cijfers"]')).toContainText("zoek ik de echte datum nog op");
  await expect(page.locator(".agenda")).toContainText("ZZZ");
  await expect(page.locator(".agenda")).not.toContainText("NVDA");
  answer();
  await expect(page.locator(".agenda section", { hasText: "15 januari" })).toContainText("NVDA");
});

test("the next visit opens at once, and a refused session leads to the login", async ({ page }) => {
  await mockMarket(page);
  await login(page, "/?s=NVDA");
  await page.reload();
  await expect(page.getByLabel("Commando of symbool")).toBeVisible();
  await page.context().clearCookies();
  await page.reload();
  await expect(page.getByLabel("Wachtwoord")).toBeVisible();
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
    for (const screen of ["NVDA RELATIES", "KANSEN", "MACRO", "SATELLIET", "ENERGIE", "FONDSEN", "OVERNAMES", "BEGRIPPEN"]) {
      await command(page, screen);
      await expect(page.locator("main :is(.panel, .satellite):visible").first()).toBeVisible();
      await page.waitForTimeout(400);
      await expectFits(page);
      await shoot(page, `${size}-${screen}`);
    }
    await page.close();
  });
