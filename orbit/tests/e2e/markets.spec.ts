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

test("quant: risk, chances, tested rules, and the own shares ranked", async ({ page }) => {
  await mockMarket(page);
  await login(page, "/?s=NVDA");
  await command(page, "NVDA QUANT");
  const risk = page.locator('[data-panel="quant-risico"]');
  await expect(risk).toContainText("Sharpe");
  await expect(risk).toContainText("Veilige rente: 4,50%");
  await expect(page.locator(".quant-head .logo img")).toBeVisible();
  await risk.getByRole("button", { name: "Alles" }).click();
  const chances = page.locator('[data-panel="quant-kansen"]');
  await expect(chances).toContainText("geen voorspelling");
  const area = chances.locator(".plot-area");
  await area.scrollIntoViewIfNeeded();
  await area.hover();
  await expect(chances.locator(".plot-read time")).toHaveText(/^\d+ beursdagen$/);
  const rules = page.locator('[data-panel="quant-regels"]');
  await expect(rules.locator("tbody tr")).toHaveCount(6);
  await rules.getByRole("button", { name: "Momentum" }).click();
  await expect(rules.locator(".plot-read")).toContainText("Momentum");
  const ranked = page.locator('[data-panel="quant-factoren"] tbody tr');
  await expect(ranked.first()).toBeVisible();
  // A symbol from the command bar stays on this screen.
  await command(page, "AMD");
  await expect(page.locator(".quant-head h2")).toHaveText("AMD");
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
    for (const screen of ["NVDA RELATIES", "KANSEN", "NVDA QUANT", "MACRO", "FONDSEN", "OVERNAMES", "BEGRIPPEN"]) {
      await command(page, screen);
      await expect(page.locator("main .panel:visible").first()).toBeVisible();
      await page.waitForTimeout(400);
      await expectFits(page);
      await shoot(page, `${size}-${screen}`);
    }
    await page.close();
  });
