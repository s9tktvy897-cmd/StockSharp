import { expect, test } from "@playwright/test";
import { mockMarket } from "./fixtures";
import { SIZES, type Size, command, expectFits, expectNoProblems, login, open, shoot } from "./helpers";

expectNoProblems();

test("live prices, their label, and an alert that goes off once", async ({ page }) => {
  const market = await mockMarket(page);
  await login(page, "/?s=NVDA");
  const row = page.locator(".watch tbody tr", { hasText: "NVDA" });
  await expect(row).toContainText("100,00");
  await expect(row).toContainText("+2,04%");
  await expect(page.locator(".feed")).toContainText("Live");
  await expect.poll(() => market.subscribed.has("NVDA")).toBe(true);
  await command(page, "ALERT NVDA > 104");
  market.trade("NVDA", 105.5);
  await expect(row).toContainText("105,50");
  await expect(page.locator(".toasts [data-tone=alert]")).toHaveCount(1);
  await page.mouse.move(2, 2); // the legend follows the mouse
  market.trade("NVDA", 106);
  await expect(row).toContainText("106,00");
  await expect(page.locator(".toasts [data-tone=alert]")).toHaveCount(1);
  await expect(page.locator(".chart-legend")).toContainText("106,00");
});

test("the feed connects again after it was cut", async ({ page }) => {
  const market = await mockMarket(page);
  await login(page, "/?s=NVDA");
  await expect(page.locator(".feed")).toContainText("Live");
  await market.sockets[0]!.close();
  await expect(page.locator(".feed")).toContainText("Geen live koersen");
  await expect.poll(() => market.sockets.length, { timeout: 8000 }).toBe(2);
  await expect(page.locator(".feed")).toHaveAttribute("data-state", "bewaard");
});

test("a live connection that stays silent is not called live", async ({ page }) => {
  const market = await mockMarket(page);
  await login(page, "/?s=NVDA");
  await expect(page.locator(".feed")).toContainText("Live");
  market.sockets[0]!.send(JSON.stringify({ type: "error", msg: "Subscribing to too many symbols" }));
  await expect(page.locator(".feed")).toHaveAttribute("title", /too many symbols/);
  await page.clock.runFor(35_000);
  await expect(page.locator(".feed")).toContainText("Live is stil");
  market.trade("NVDA", 107);
  await page.clock.runFor(2_000);
  await expect(page.locator(".feed")).not.toContainText("stil");
});

test("a chart keeps its lines and choices after reloading", async ({ page }) => {
  await mockMarket(page);
  await login(page, "/?s=NVDA");
  await expect(page.locator(".chart-legend")).toContainText("EMA 20");
  await page.getByRole("button", { name: "Horizontale lijn" }).click();
  await page.locator(".chart-canvas").click({ position: { x: 200, y: 150 } });
  await expect(page.getByRole("button", { name: "Alles wissen" })).toBeVisible();
  await page.waitForTimeout(550); // two quick clicks count as a double click
  await page.getByRole("button", { name: "Fibonacci" }).click();
  await page.locator(".chart-canvas").click({ position: { x: 100, y: 185 } });
  await page.waitForTimeout(550);
  await page.locator(".chart-canvas").click({ position: { x: 300, y: 90 } });
  const kinds = () => page.evaluate(() => Object.values((JSON.parse(localStorage.getItem("orbit-user-v1")!) as { data: { drawings: Record<string, { kind: string }> } }).data.drawings).map((d) => d.kind).sort());
  await expect.poll(kinds).toEqual(["fib", "horizontal"]);
  await command(page, "NVDA VWAP");
  await expect(page.locator(".chart-legend")).toContainText("VWAP dag");
  await expect(page.locator(".sync:not(.feed)")).toHaveText("Bewaard");
  await page.reload();
  await expect(page.locator(".chart-legend")).toContainText("VWAP dag");
  await expect(page.getByRole("button", { name: "Alles wissen" })).toBeVisible();
  await shoot(page, "chart-lines");
});

test("the command bar finds a company by its name", async ({ page }) => {
  await mockMarket(page);
  await login(page, "/?s=SPY");
  await page.getByLabel("Commando of symbool").fill("testb");
  await expect(page.getByRole("option", { name: /Testbedrijf/ })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/s=NVDA/);
});

for (const size of Object.keys(SIZES) as Size[])
  test(`market screens on ${size}`, async ({ browser }) => {
    const page = await open(browser, size);
    await mockMarket(page);
    await login(page, "/?s=NVDA");
    if (size === "telefoon") await page.locator(".watch tbody tr").first().click();
    await expect(page.locator(".chart-legend")).toContainText(size === "telefoon" ? "Vol" : "EMA 20");
    await page.waitForTimeout(400);
    await expectFits(page);
    await shoot(page, `m-${size}-terminal`);
    await command(page, "VS NVDA AMD");
    await expect(page.locator(".chart-compare")).toContainText("AMD");
    await page.waitForTimeout(300);
    await shoot(page, `m-${size}-compare`);
    await page.goto("/grafieken?s=NVDA");
    await page.getByRole("button", { name: size === "telefoon" ? "2" : "4", exact: true }).click();
    await page.getByRole("button", { name: /^Indicatoren/ }).first().click();
    await page.getByRole("switch", { name: "RSI" }).click();
    await page.getByRole("switch", { name: "MACD" }).click();
    await page.getByRole("switch", { name: "Profiel" }).click();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
    await expectFits(page);
    await shoot(page, `m-${size}-charts`);
  });

test("the chart fetches the past when someone moves to the left", async ({ page }) => {
  await mockMarket(page);
  const asked: number[] = [];
  page.on("request", (r) => { const q = new URL(r.url()).searchParams; if (q.get("tf") === "1D" && q.get("before")) asked.push(Number(q.get("before"))); });
  await login(page, "/?s=NVDA");
  await command(page, "NVDA 1D");
  const chart = page.locator(".chart-canvas");
  await expect(chart.locator("canvas").first()).toBeVisible();
  await page.waitForTimeout(500);
  expect(asked).toEqual([]);
  const box = (await chart.boundingBox())!;
  await page.mouse.move(box.x + 300, box.y + 150);
  for (let i = 0; i < 14; i++) await page.mouse.wheel(0, 400); // zooming out
  await expect.poll(() => asked.length).toBeGreaterThan(0);
  for (let i = 0; i < 12; i++) await page.mouse.wheel(-400, 0);
  await expect.poll(() => asked.length).toBeGreaterThan(1);
  // Each question goes on where the last piece began, and none is asked twice.
  expect([...asked].sort((a, b) => b - a)).toEqual(asked);
  expect(new Set(asked).size).toBe(asked.length);
  await expect(page.locator(".chart-past")).toHaveCount(0);
  await shoot(page, "past");
});
