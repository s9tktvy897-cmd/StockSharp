import { expect, test } from "@playwright/test";
import { mockMarket } from "./fixtures";
import { SIZES, type Size, command, expectFits, expectNoProblems, login, open, shoot } from "./helpers";

expectNoProblems();

test("news: merged, filtered, harmless, and a broken source is named", async ({ page }) => {
  await mockMarket(page);
  await login(page);
  await expect(page.locator(".headline")).toContainText("Testbedrijf stijgt");
  await command(page, "NIEUWS");
  await expect(page.locator(".news li")).toHaveCount(2);
  await expect(page.locator(".news li").first()).toContainText("ook bij Bron B");
  await expect(page.locator(".news li").first()).toContainText("<b>geen html</b>");
  await expect(page.getByText("Testbron ligt eruit.")).toBeVisible();
  await page.getByLabel("Zoeken in nieuws").fill("olie");
  await expect(page.locator(".news li")).toHaveCount(1);
  await page.getByRole("button", { name: "Per aandeel" }).click();
  await expect(page.getByText("Bericht over een aandeel")).toBeVisible();
  await expect(page.locator(".news a")).toHaveCount(0); // the link was not https
});

test("figures: years only, and the agenda marks my own shares", async ({ page }) => {
  await mockMarket(page);
  await login(page, "/?s=NVDA");
  await command(page, "NVDA CIJFERS");
  await expect(page.getByRole("button", { name: "Per kwartaal" })).toBeDisabled();
  await expect(page.locator(".detail")).toContainText("Omzet in USD, in miljard");
  await command(page, "AGENDA");
  await expect(page.locator(".countdown")).toContainText("NVDA");
  // The calendar guessed the 14th; the company itself said the 15th.
  await expect(page.locator(".countdown")).toContainText("vrijdag 15 januari, na sluiting");
  await expect(page.locator(".agenda [data-mine]")).toHaveCount(1);
  await expect(page.locator(".agenda [data-mine]")).toContainText("Bevestigd");
  await page.getByRole("button", { name: /Alleen mijn aandelen/ }).click();
  await expect(page.locator(".agenda tbody tr")).toHaveCount(1);
});

test("a widget page is closed to strangers, takes only known widgets, and cannot be broken out of", async ({ page }) => {
  expect((await page.request.get("/api/widget?w=events")).status()).toBe(401);
  await page.route("https://s3.tradingview.com/**", (r) => r.fulfill({ contentType: "text/javascript", body: "document.body.dataset.ran = 1" }));
  await mockMarket(page);
  await login(page, "/heatmap");
  await expect(page.frameLocator(".widget iframe").locator("body")).toHaveAttribute("data-ran", "1");
  expect((await page.request.get("/api/widget?w=evil")).status()).toBe(404);
  const answer = await page.request.get(`/api/widget?w=events&c=${encodeURIComponent('{"a":"</script><script>alert(1)</script>"}')}`);
  expect(await answer.text()).not.toContain("alert(1)</script>");
  expect(answer.headers()["content-security-policy"]).not.toContain("allow-same-origin");
  await command(page, "GRAFIEKEN");
  await page.getByRole("button", { name: "Pro", exact: true }).click();
  await page.getByRole("button", { name: "Koersdoelen", exact: true }).click();
  await expect(page.locator(".widget iframe")).toHaveAttribute("src", /Price%25?1Target/);
  await page.getByRole("button", { name: "Live", exact: true }).click();
  await expect(page.locator(".widget iframe")).toHaveCount(0);
});

for (const size of Object.keys(SIZES) as Size[])
  test(`screens of phase 3 and 4 fit on ${size}`, async ({ browser }) => {
    const page = await open(browser, size);
    await page.route("https://s3.tradingview.com/**", (r) => r.fulfill({ contentType: "text/javascript", body: "" }));
    await mockMarket(page);
    await login(page, "/?s=NVDA");
    for (const screen of ["NVDA CIJFERS", "NIEUWS", "SECTOR", "HEAT", "AGENDA", "SCREEN"]) {
      await command(page, screen);
      await expect(page.locator("main .panel:visible").first()).toBeVisible();
      await expectFits(page);
      await shoot(page, `${size}-${screen}`);
    }
    await page.close();
  });
