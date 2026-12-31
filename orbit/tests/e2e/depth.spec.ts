import { expect, test } from "@playwright/test";
import { mockMarket } from "./fixtures";
import { SIZES, type Size, command, expectFits, expectNoProblems, login, open, shoot } from "./helpers";

expectNoProblems();

test("insiders: own purchases apart from plans, a cluster, and dots in the chart", async ({ page }) => {
  await mockMarket(page);
  await login(page, "/?s=NVDA");
  await command(page, "NVDA INSIDER");
  const tab = page.locator(".detail");
  await expect(tab.locator(".notice")).toContainText("2 bestuurders kochten");
  await expect(tab.locator("table").first().locator("tbody tr")).toHaveCount(3);
  await expect(tab.locator("summary")).toContainText("(2)");
  await expect(tab).toContainText("30 dagen"); // politician: days between trade and report
  await expect(page.locator(".chart-foot")).toContainText("bestuurder kocht");
  await command(page, "NVDA SHORT");
  await expect(tab).toContainText("Dit is iets anders dan short interest");
});

test("options, debt, report, borrowing and estimates explain themselves", async ({ page }) => {
  await mockMarket(page);
  await login(page, "/?s=NVDA");
  const tab = page.locator(".detail");
  await command(page, "NVDA OPTIES");
  await expect(tab.locator(".lead")).toContainText("± 15,5%"); // 48% × √(38/365)
  await expect(tab).toContainText("Bescherming tegen een daling is duurder");
  await expect(tab).toContainText("geen voorspelling");
  await expect(tab.locator(".facts").first()).toContainText("± 7,4%"); // √((60² − 40²) × 10/365)
  await command(page, "NVDA SCHULD");
  await expect(tab).toContainText("alleen in betaalde bronnen");
  await command(page, "NVDA JAARVERSLAG");
  await expect(tab.locator(".passages").first().locator("li")).toHaveCount(6);
  await expect(tab.locator(".passages li").first()).toContainText("<b>without markup</b>");
  await tab.getByRole("button", { name: "AMD" }).click();
  await expect(page.locator(".quote-symbol").first()).toHaveText("AMD");
  await command(page, "NVDA SHORT");
  await expect(tab).toContainText("Moeilijk");
  await command(page, "NVDA RATINGS");
  await expect(tab).toContainText("+5,0%");
  await command(page, "RADAR");
  await expect(page.locator('[data-panel="markt"]')).toContainText("Geld in het systeem");
});

test("no field makes an iPhone zoom in", async ({ browser }) => {
  const page = await open(browser, "telefoon");
  await mockMarket(page);
  await login(page, "/?s=NVDA");
  for (const screen of ["NVDA NOTITIES", "GRAFIEKEN", "SCREEN", "PORT", "ALERTS", "NIEUWS"]) {
    await command(page, screen);
    await page.waitForTimeout(200);
    const small = await page.locator("input, select, textarea").evaluateAll((all) => all.filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.outerHTML.slice(0, 80)));
    expect(small, screen).toEqual([]);
  }
  await page.close();
});

test("why: the parts add up, and every section has an answer", async ({ page }) => {
  await mockMarket(page);
  await login(page, "/?s=NVDA");
  await command(page, "NVDA WAAROM");
  const rows = page.locator(".split-row b");
  await expect(rows).toHaveCount(4);
  const [all, ...parts] = (await rows.allTextContents()).map((t) => Number(t.replace("−", "-").replace(",", ".").replace("%", "")));
  expect(Math.abs(parts.reduce((a, b) => a + b, 0) - all!)).toBeLessThan(0.03);
  const tab = page.locator(".detail");
  await expect(tab).toContainText("geen bewezen verklaring");
  await expect(tab).toContainText("keer hoger dan voor de cijfers");
  await expect(tab).toContainText("+200%");
  await expect(tab).toContainText("Wikipedia-pagina");
});

test("radar: signals show their basis and open the share", async ({ page }) => {
  await mockMarket(page);
  await login(page, "/?s=SPY");
  await command(page, "RADAR");
  const bought = page.locator(".signals li", { hasText: "2 bestuurders kochten" });
  await expect(bought).toContainText("Eva Proef");
  await expect(page.locator(".signals li", { hasText: "het daggemiddelde" }).first()).toContainText("over de 20 dagen ervoor");
  await expect(page.locator(".signals li", { hasText: "wijziging in de leiding" })).toContainText("AAPL");
  await expect(page.getByText("3.000 stijgers")).toBeVisible();
  await bought.getByRole("button").click();
  await expect(page.getByRole("tab", { name: "Insiders en fondsen" })).toHaveAttribute("aria-selected", "true");
});

for (const size of Object.keys(SIZES) as Size[])
  test(`screens of phase 5 fit on ${size}`, async ({ browser }) => {
    const page = await open(browser, size);
    await mockMarket(page);
    await login(page, "/?s=NVDA");
    for (const screen of ["NVDA OVERZICHT", "NVDA LIVE", "NVDA INSIDER", "NVDA OPTIES", "NVDA SHORT", "NVDA SCHULD", "NVDA JAARVERSLAG", "NVDA RATINGS", "NVDA WAAROM", "RADAR"]) {
      await command(page, screen);
      await expect(page.locator("main .panel:visible").first()).toBeVisible();
      await page.waitForTimeout(400);
      await expectFits(page);
      await shoot(page, `${size}-${screen}`);
    }
    await page.close();
  });
