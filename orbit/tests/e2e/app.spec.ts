import { type Browser, type Page, expect, test } from "@playwright/test";

const SIZES = { laptop: { width: 1440, height: 900 }, tablet: { width: 1024, height: 768 }, telefoon: { width: 390, height: 844 } };
const problems: string[] = [];

function watch(page: Page): void {
  page.on("console", (m) => {
    // The browser itself logs refused logins (401, 403, 429); that is not a fault in the app.
    if (m.type() === "error" && !/status of 4\d\d/.test(m.text())) problems.push(m.text());
  });
  page.on("pageerror", (e) => problems.push(e.message));
}
async function login(page: Page, path = "/"): Promise<void> {
  watch(page);
  await page.goto(path);
  await page.getByLabel("Wachtwoord").fill("alleen-voor-de-test");
  await page.getByRole("button", { name: "Inloggen" }).click();
  await expect(page.getByLabel("Commando of symbool")).toBeVisible();
}
const open = async (browser: Browser, size: keyof typeof SIZES = "laptop") => {
  const context = await browser.newContext({ viewport: SIZES[size], hasTouch: size === "telefoon", isMobile: size === "telefoon", locale: "nl-NL" });
  return context.newPage();
};
const command = async (page: Page, text: string) => {
  await page.getByLabel("Commando of symbool").fill(text);
  await page.keyboard.press("Enter");
};

test.beforeEach(() => void (problems.length = 0));
test.afterEach(() => expect(problems).toEqual([]));

test("a wrong password is refused and the security headers are on", async ({ page }) => {
  watch(page);
  const response = await page.goto("/");
  expect(response!.headers()["content-security-policy"]).toContain("default-src 'none'");
  expect(response!.headers()["x-robots-tag"]).toContain("noindex");
  await page.getByLabel("Wachtwoord").fill("fout");
  await page.getByRole("button", { name: "Inloggen" }).click();
  await expect(page.getByRole("alert")).toHaveText("Dit wachtwoord klopt niet.");
  expect((await page.request.get("/api/state")).status()).toBe(401);
});

test("commands and shortcuts", async ({ page }) => {
  await login(page);
  await page.keyboard.press("Control+k");
  await command(page, "AMD NOTITIES");
  await expect(page.getByLabel("Notitie bij AMD")).toBeVisible();
  await page.keyboard.press("9");
  await expect(page.getByRole("heading", { name: "Transacties" })).toBeVisible();
  await page.getByLabel("Aantal").press("1"); // a digit in a field must not change the screen
  await expect(page.getByRole("heading", { name: "Transacties" })).toBeVisible();
  await command(page, "ALERT NVDA > 1.234,50");
  await command(page, "ALERTS");
  await expect(page.getByText("boven $ 1.234,50", { exact: true })).toBeVisible();
  await command(page, "HELP");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await command(page, "NVDA ONZIN");
  await expect(page.locator(".command-error")).toContainText("ken ik niet");
});

test("arrow keys walk through the watchlist and F fills the screen", async ({ page }) => {
  await login(page, "/?s=NVDA");
  await page.keyboard.press("ArrowDown");
  await expect(page).toHaveURL(/s=AAPL/);
  await page.keyboard.press("f");
  await expect(page.locator('[data-panel="chart"][data-full]')).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-full]")).toHaveCount(0);
});

test("two devices share data, and neither overwrites the other", async ({ browser }) => {
  const laptop = await open(browser);
  const phone = await open(browser, "telefoon");
  await login(laptop, "/?s=NVDA");
  await login(phone, "/?s=NVDA");
  await command(laptop, "NVDA NOTITIES");
  await laptop.getByLabel("Notitie bij NVDA").fill("Van de laptop");
  await expect(laptop.locator(".sync")).toHaveText("Bewaard");
  await command(phone, "AAPL NOTITIES");
  await phone.getByLabel("Notitie bij AAPL").fill("Van de telefoon");
  await expect(phone.locator(".sync")).toHaveAttribute("data-state", "bewaard");
  await laptop.reload();
  await command(laptop, "AAPL NOTITIES");
  await expect(laptop.getByLabel("Notitie bij AAPL")).toHaveValue("Van de telefoon");
  await command(laptop, "NVDA NOTITIES");
  await expect(laptop.getByLabel("Notitie bij NVDA")).toHaveValue("Van de laptop");
});

test("portfolio: average price in Dutch notation, and no selling what you do not have", async ({ page }) => {
  await login(page, "/portefeuille");
  const add = async (side: string, quantity: string, price: string) => {
    await page.getByLabel("Soort").selectOption(side);
    await page.getByLabel("Symbool", { exact: true }).fill("nvda");
    await page.getByLabel("Aantal").fill(quantity);
    await page.getByLabel("Prijs per stuk").fill(price);
    await page.getByLabel("Dollar per euro").fill("1,25");
    await page.getByRole("button", { name: "Opslaan" }).click();
  };
  await add("buy", "10", "1.000,50");
  await add("buy", "10", "2.000,50");
  await expect(page.locator('[data-panel="posities"] tbody tr')).toContainText("$ 1.500,50");
  await add("sell", "21", "10");
  await expect(page.locator(".form-error")).toContainText("meer NVDA");
});

for (const [name, viewport] of Object.entries(SIZES))
  test(`every screen fits on ${name}`, async ({ browser }) => {
    const page = await open(browser, name as keyof typeof SIZES);
    await page.goto("/");
    await page.waitForTimeout(300);
    const shot = (file: string) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}-${file}.png` }) : undefined);
    await shot("login");
    await login(page);
    for (const screen of ["", "wereld", "portefeuille", "alerts", "instellingen", "heatmap"]) {
      await page.goto(`/${screen}?s=NVDA`);
      await expect(page.locator(".panel").first()).toBeVisible();
      await page.waitForTimeout(350);
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(width).toBeLessThanOrEqual(viewport.width);
      await shot(screen || "terminal");
    }
    if (name === "telefoon") {
      await page.goto("/");
      await page.locator(".watch tbody tr").nth(1).click();
      await page.waitForTimeout(300);
      await shot("aandeel");
      const small = await page.evaluate(() =>
        [...document.querySelectorAll("button, input, select")]
          .filter((e) => (e as HTMLElement).checkVisibility({ visibilityProperty: true }))
          .map((e) => ({ text: e.getAttribute("aria-label") ?? e.textContent, height: e.getBoundingClientRect().height }))
          .filter((e) => e.height > 0 && e.height < 44));
      expect(small).toEqual([]);
      const squeezed = await page.evaluate(() =>
        [...document.querySelectorAll(".watch-tabs button")].filter((e) => e.checkVisibility() && e.scrollWidth > e.clientWidth + 1).length);
      expect(squeezed).toBe(0);
    }
  });
