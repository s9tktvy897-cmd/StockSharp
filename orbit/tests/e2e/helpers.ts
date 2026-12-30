import { type Browser, type Page, expect, test } from "@playwright/test";

export const SIZES = { laptop: { width: 1440, height: 900 }, tablet: { width: 1024, height: 768 }, telefoon: { width: 390, height: 844 } };
export type Size = keyof typeof SIZES;
const problems: string[] = [];

export function watch(page: Page): void {
  page.on("console", (m) => {
    // The browser itself logs refusals (401, 429) and missing keys (503); that is not a fault in the app.
    if (m.type() === "error" && !/status of (4\d\d|503)/.test(m.text())) problems.push(m.text());
  });
  // Playwright blocks service workers with a script of its own, which fails in an isolated widget page.
  page.on("pageerror", (e) => void (/'serviceWorker' property/.test(e.message) || problems.push(e.message)));
}
/** Every test fails when our own code writes an error to the console. */
export function expectNoProblems(): void {
  test.beforeEach(() => void (problems.length = 0));
  test.afterEach(() => expect(problems).toEqual([]));
}
export async function login(page: Page, path = "/"): Promise<void> {
  watch(page);
  // The widgets of TradingView are not ours to test. A route of the page itself goes first.
  await page.context().route("https://s3.tradingview.com/**", (r) => r.fulfill({ contentType: "text/javascript", body: "" }));
  // Sources without a key would be asked for real here, so they are closed unless a test gives an answer.
  await page.context().route(/\/api\/(rate|world|macro|ownership)\b/, (r) => r.fulfill({ status: 503, json: { error: "TEST", message: "Niet in deze test." } }));
  await page.goto(path);
  await page.getByLabel("Wachtwoord").fill("alleen-voor-de-test");
  await page.getByRole("button", { name: "Inloggen" }).click();
  await expect(page.getByLabel("Commando of symbool")).toBeVisible();
}
export const open = async (browser: Browser, size: Size = "laptop") => {
  const context = await browser.newContext({ viewport: SIZES[size], hasTouch: size === "telefoon", isMobile: size === "telefoon", locale: "nl-NL" });
  return context.newPage();
};
export const command = async (page: Page, text: string) => {
  await page.getByLabel("Commando of symbool").fill(text);
  await page.keyboard.press("Enter");
};
export const shoot = async (page: Page, file: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${file}.png` });
};
export const expectFits = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
