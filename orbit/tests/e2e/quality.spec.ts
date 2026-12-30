import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { mockMarket } from "./fixtures";
import { command, expectNoProblems, login } from "./helpers";

expectNoProblems();

const SCREENS = ["NVDA OVERZICHT", "NVDA LIVE", "NVDA NIEUWS", "NVDA CIJFERS", "NVDA RATINGS", "NVDA INSIDER", "NVDA OPTIES", "NVDA SHORT", "NVDA SCHULD", "NVDA JAARVERSLAG", "NVDA RELATIES", "NVDA WAAROM", "NVDA NOTITIES", "GRAFIEKEN", "KANSEN", "HEATMAP", "SECTOR", "NIEUWS", "WERELD", "AGENDA", "SCREEN", "PORT", "RADAR", "MACRO", "SATELLIET", "ENERGIE", "FONDSEN", "OVERNAMES", "BEGRIPPEN", "ALERTS", "INSTELLINGEN", "HELP"];
test("no accessibility faults on any screen", async ({ page }) => {
  test.setTimeout(90_000);
  await mockMarket(page);
  await login(page, "/?s=NVDA");
  const faults: string[] = [];
  for (const screen of SCREENS) {
    await command(page, screen);
    await page.waitForTimeout(350);
    // Text that is still fading in has less contrast than it ends with.
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getComputedTiming().iterations === Infinity));
    const { violations } = await new AxeBuilder({ page }).exclude("iframe").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    for (const v of violations) faults.push(`${screen}: ${v.id} ${v.nodes.slice(0, 3).map((n) => `${n.target.join(" ")} ${n.any[0]?.message ?? ""}`).join(" | ")}`);
  }
  expect(faults).toEqual([]);
});

test("the main screen is usable within two seconds on a normal connection", async ({ page }) => {
  await mockMarket(page);
  await login(page, "/?s=NVDA");
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.clearBrowserCache");
  // 20 Mbit/s with 40 ms, and a laptop that is half as fast as this machine.
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 40, downloadThroughput: 2_500_000, uploadThroughput: 625_000 });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 2 });
  const start = Date.now();
  await page.reload({ waitUntil: "commit" });
  await expect(page.locator(".watch tbody tr").first()).toContainText("100,00");
  await expect(page.locator(".chart-canvas canvas").first()).toBeVisible();
  const took = Date.now() - start;
  console.log(`main screen: ${took} ms`);
  expect(took).toBeLessThan(2000);
});
