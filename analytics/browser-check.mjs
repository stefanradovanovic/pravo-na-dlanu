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
  assert.equal(original.schedule.paused, false);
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

  async function schedule(start, end) {
    await page.locator("#hours input").first().fill(start);
    await page.locator("#hours input").last().fill(end);
    await page.getByText("Закажи за данас").click();
    await page.waitForFunction(
      (start) => window.dashboardSettings.schedule.start === start,
      Number(start.slice(0, 2)) * 60 + Number(start.slice(3)),
    );
  }
  await schedule("14:15", "17:15");
  await page.getByText("Паузирај гласање").click();
  await page.getByText("Настави по распореду").waitFor();
  const d = await (await page.request.get(url + "/data")).json();
  assert.equal(d.settings.schedule.paused, true);
  assert.equal(d.settings.schedule.end, 1035);
  assert.ok(d.pages.some(([path]) => path === "/institucije/skupstina"));
  await page.getByText("Настави по распореду").click();
  await page.getByText("Паузирај гласање").waitFor();
  await schedule("18:00", "20:00");
  await page.getByText("Уклони термин").click();
  await page.getByText("Нема термина").waitFor();
  await page.evaluate(() => window.socket.close());
  await page.setViewportSize({ width: 1280, height: 800 });
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 1280);
  assert.deepEqual(errors, []);
  console.log(
    "Verified mobile and desktop layout, presence, LCD publish/clear and live schedule, pause and resume.",
  );
} finally {
  await browser.close();
}
