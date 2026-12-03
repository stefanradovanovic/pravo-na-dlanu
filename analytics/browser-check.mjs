// Run against npm run dev on port 8788 with isolated local storage.
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 375, height: 810 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const url = "http://127.0.0.1:8788/admin/analitika";
  await page.goto(url);
  await page.locator("#notice").waitFor();
  const original = await page.evaluate(() => window.dashboardSettings);
  assert.equal(original.notice, "");
  assert.ok(!original.hours);
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 375);
  await page.evaluate(async () => {
    window.notices = [];
    window.socket = new WebSocket("ws://127.0.0.1:8788/live-presence");
    window.socket.onmessage = (e) =>
      window.notices.push(JSON.parse(e.data).notice);
    await new Promise((resolve) => (window.socket.onopen = resolve));
    window.socket.send(
      JSON.stringify({
        id: crypto.randomUUID(),
        path: "/institucije/skupstina",
      }),
    );
  });
  await page.fill("#notice", "Пробна порука");
  await page.getByText("Објави поруку", { exact: true }).click();
  await page.waitForFunction(() => window.notices.includes("Пробна порука"));
  await page.getByText("Уклони поруку", { exact: true }).click();
  await page.waitForFunction(
    () => window.notices.length >= 3 && window.notices.at(-1) === "",
  );
  await page.locator("#hours input").first().fill("19");
  await page.locator("#hours input").last().fill("21");
  await page.getByText("Сачувај за следеће издање").click();
  await page.locator("a[download]").waitFor();
  const d = await (await page.request.get(url + "/data")).json();
  assert.deepEqual(d.settings.hours, { open: 19, close: 21 });
  assert.ok(d.pages.some(([path]) => path === "/institucije/skupstina"));
  await page.getByText("Откажи промену").click();
  await page.locator("a[download]").waitFor({ state: "hidden" });
  await page.evaluate(() => window.socket.close());
  await page.setViewportSize({ width: 1280, height: 800 });
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 1280);
  assert.deepEqual(errors, []);
  console.log(
    "Verified mobile and desktop layout, presence, LCD publish/clear and schedule staging/cancellation.",
  );
} finally {
  await browser.close();
}
