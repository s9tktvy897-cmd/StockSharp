import { type Page, expect, test } from "@playwright/test";
import { mockMarket, ownStorage } from "./fixtures";
import { SIZES, expectNoProblems, login, open, shoot } from "./helpers";

expectNoProblems();
test.use({ viewport: SIZES.laptop });
type Saved = { kind: string; points: { time: number; price: number }[] };
const drawings = (page: Page) => page.evaluate(() => Object.values((JSON.parse(localStorage.getItem("orbit-user-v1") ?? "{}") as { data?: { drawings: Record<string, Saved> } }).data?.drawings ?? {}));
const tool = (page: Page, name: string) => page.getByRole("toolbar", { name: "Tekenhulpmiddelen" }).getByRole("button", { name, exact: true });
const canvas = (page: Page) => page.locator(".chart-canvas");

test("a position: placed with one click, pulled to size, and calculated", async ({ page }) => {
  await mockMarket(page);
  await ownStorage(page);
  await login(page, "/grafieken?s=NVDA");
  await expect(page.locator(".chart-legend")).toContainText("EMA 20");
  await tool(page, "Longpositie").click();
  await canvas(page).click({ position: { x: 700, y: 260 } });
  const card = page.getByRole("region", { name: "Longpositie" });
  await expect(card).toContainText("2,00 : 1");
  await expect(card).toContainText("33% raak");
  await expect(card).toContainText("Dit is het verleden, geen voorspelling");
  await card.getByLabel("Rekening").fill("10.000");
  await card.getByLabel("Risico").fill("2");
  await card.getByLabel("Instap").fill("100");
  await card.getByLabel("Doel").fill("112,50");
  await card.getByLabel("Stop").fill("95");
  await page.keyboard.press("Enter");
  // 2% of 10,000 is 200 dollar; at 5 dollar a share that is 40 shares.
  await expect(card.locator("dl").last()).toContainText("40");
  await expect(card.locator("dl").last()).toContainText("500,00");
  await expect(card).toContainText("2,50 : 1");
  await page.mouse.move(5, 5);
  await shoot(page, "tool-long");

  // A stop on the wrong side stays on its own side.
  await card.getByLabel("Stop").fill("130");
  await page.keyboard.press("Enter");
  await expect(card.getByLabel("Stop")).toHaveValue("99,99");

  const before = (await drawings(page))[0]!;
  const box = (await canvas(page).boundingBox())!;
  // Inside the zone of the target, which runs to the right from the place of the click.
  await page.mouse.move(box.x + 850, box.y + 120);
  await page.waitForTimeout(550);
  // Pull the whole drawing by its inside, which must leave the chart itself in place.
  await page.mouse.down();
  await page.mouse.move(box.x + 760, box.y + 70, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await drawings(page))[0]!.points[0]!.price).not.toBe(before.points[0]!.price);
  const after = (await drawings(page))[0]!;
  expect(after.points[1]!.price - after.points[0]!.price).toBeCloseTo(before.points[1]!.price - before.points[0]!.price, 6);
  expect(after.points[0]!.time).toBeLessThan(before.points[0]!.time);
  await page.keyboard.press("Escape");
  await card.getByRole("button", { name: "Tekening wissen" }).click();
  await expect.poll(async () => (await drawings(page)).length).toBe(0);
});

test("every tool leaves its drawing, and the band shows the past", async ({ page }) => {
  await mockMarket(page);
  await ownStorage(page);
  await login(page, "/grafieken?s=NVDA");
  await expect(page.locator(".chart-legend")).toContainText("EMA 20");
  await page.getByRole("button", { name: /^Indicatoren/ }).click();
  await page.getByRole("switch", { name: "Bandbreedte" }).click();
  await page.getByRole("switch", { name: "Bollinger" }).click();
  await shoot(page, "tool-menu");
  await page.keyboard.press("Escape");
  await expect(page.locator(".chart-foot")).toContainText("geen voorspelling");
  const spots: [string, ...[number, number][]][] = [
    ["Prognose", [930, 240], [1090, 120]], ["Meten", [300, 300], [420, 160]], ["Rechthoek", [520, 120], [640, 210]], ["Trendlijn", [120, 330], [260, 220]],
    ["Straal", [180, 60], [330, 90]], ["Kanaal", [660, 330], [860, 250], [760, 350]], ["Shortpositie", [480, 280]],
  ];
  for (const [name, ...clicks] of spots) {
    await tool(page, name).click();
    for (const [x, y] of clicks) {
      await page.waitForTimeout(550); // two quick clicks count as a double click
      await canvas(page).click({ position: { x, y } });
    }
    await page.getByRole("button", { name: "Kaart sluiten" }).click();
  }
  expect((await drawings(page)).map((d) => d.kind).sort()).toEqual(["channel", "forecast", "measure", "ray", "rect", "short", "trend"]);
  await page.mouse.move(5, 5);
  await shoot(page, "tool-all");
  await tool(page, "Tekeningen verbergen").click();
  await expect(tool(page, "Tekeningen verbergen")).toHaveAttribute("aria-pressed", "true");
});

test("a position on a phone", async ({ browser }) => {
  const page = await open(browser, "telefoon");
  await mockMarket(page);
  let past = 0;
  page.on("request", (r) => { if (r.url().includes("before=")) past++; });
  await ownStorage(page);
  await login(page, "/?s=NVDA");
  await page.locator(".watch tbody tr").first().click();
  // A phone starts with the bare price, and no figure lies on top of it.
  await expect(page.locator(".chart-legend")).toContainText("Vol");
  await expect(page.locator(".chart-legend")).not.toContainText("EMA");
  const [legend, chart] = [await page.locator(".chart-legend").boundingBox(), await canvas(page).boundingBox()];
  expect(legend!.y + legend!.height).toBeLessThanOrEqual(chart!.y + 1);
  // The latest candles only: the past is fetched when someone goes there.
  await page.waitForTimeout(600);
  expect(past).toBe(0);
  await shoot(page, "phone-bare");
  await page.getByRole("button", { name: /^Indicatoren/ }).click();
  await page.getByRole("switch", { name: "EMA" }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".chart-legend")).toContainText("EMA 20");
  await page.reload();
  await expect(page.locator(".watch tbody tr").first()).toBeVisible();
  await page.locator(".watch tbody tr").first().click();
  await expect(page.locator(".chart-legend")).toContainText("EMA 20");
  await tool(page, "Shortpositie").click();
  await canvas(page).tap({ position: { x: 150, y: 120 } });
  await expect(page.getByRole("region", { name: "Shortpositie" })).toBeVisible();
  await page.waitForTimeout(400);
  await shoot(page, "tool-phone");
});
