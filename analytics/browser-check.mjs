// Run against npm run dev on port 8788 with isolated local storage.
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    locale: "en-US",
    viewport: { width: 320, height: 810 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const origin = `http://127.0.0.1:${process.env.ASSEMBLY_DASHBOARD_PORT || 8788}`;
  const url = origin + "/admin/analitika";
  await page.goto(url);
  await page.locator("#notice").waitFor();
  function expectSiteViewers(count) {
    return page.waitForFunction(
      (expected) =>
        document.querySelector("#site-viewers").textContent === expected,
      String(count),
    );
  }
  await expectSiteViewers(0);
  assert.ok(
    !(await page.context().cookies()).some(({ name }) => name === "pnd_ignore"),
  );
  const original = await page.evaluate(() => window.dashboardSettings);
  assert.equal(original.notice, "");
  assert.equal(original.schedule.paused, false);
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 320);
  const startTime = page.getByRole("group", { name: "Почетак" });
  const endTime = page.getByRole("group", { name: "Крај" });
  async function assertTimeLayout() {
    const start = await startTime.boundingBox();
    const end = await endTime.boundingBox();
    assert.equal(start.y, end.y);
    assert.ok(end.x >= start.x + start.width);
    assert.ok(end.x - start.x - start.width <= 16);
  }
  await assertTimeLayout();
  for (const field of [startTime, endTime]) {
    const segments = field.getByRole("spinbutton");
    assert.equal(await segments.count(), 2);
    assert.equal(await segments.first().getAttribute("aria-valuemax"), "23");
    assert.equal(await segments.last().getAttribute("aria-valuemax"), "59");
  }
  await page.evaluate(
    async (socketUrl) => {
      window.notices = [];
      window.scheduleChannel = new BroadcastChannel("assembly-schedule");
      window.scheduleChannel.onmessage = ({ data }) => {
        window.confirmedSchedule = data;
      };
      window.socket = new WebSocket(socketUrl);
      window.socket.onmessage = (e) =>
        window.notices.push(JSON.parse(e.data).notice);
      await new Promise((resolve) => (window.socket.onopen = resolve));
    },
    origin.replace("http:", "ws:") + "/api/assembly-live",
  );
  await expectSiteViewers(1);
  await page.fill("#notice", "Пробна порука");
  await page.getByText("Објави поруку", { exact: true }).click();
  await page.waitForFunction(() => window.notices.includes("Пробна порука"));
  await page.getByText("Уклони поруку", { exact: true }).click();
  await page.waitForFunction(
    () => window.notices.length >= 3 && window.notices.at(-1) === "",
  );

  const saveTime = page.getByRole("button", { name: "Закажи за данас" });
  async function enterTime(field, time) {
    await field.getByRole("spinbutton", { name: "сат", exact: true }).focus();
    for (const digit of time.replace(":", "")) await page.keyboard.press(digit);
  }
  async function schedule(start, end) {
    await enterTime(startTime, start);
    await enterTime(endTime, end);
    await saveTime.click();
    await page.waitForFunction(
      (start) => window.dashboardSettings.schedule.start === start,
      Number(start.slice(0, 2)) * 60 + Number(start.slice(3)),
    );
  }
  await schedule("14:15", "17:15");
  await page.waitForFunction(
    () => window.confirmedSchedule?.schedule.start === 855,
  );
  const confirmed = await page.evaluate(() => window.confirmedSchedule);
  assert.equal(confirmed.schedule.end, 1035);
  assert.ok(Number.isSafeInteger(confirmed.now));
  assert.ok(Number.isSafeInteger(confirmed.received));
  await enterTime(endTime, "13:30");
  assert.ok(await saveTime.isDisabled());
  await page.locator("#hours").getByText("Одустани").click();
  await page.getByText("Паузирај гласање").click();
  await page.getByText("Настави по распореду").waitFor();
  const d = await (await page.request.get(url + "/data")).json();
  assert.equal(d.settings.schedule.paused, true);
  assert.equal(d.settings.schedule.end, 1035);
  assert.deepEqual(Object.keys(d).sort(), ["now", "settings"]);
  await page.getByText("Настави по распореду").click();
  await page.getByText("Паузирај гласање").waitFor();
  await schedule("18:00", "00:00");
  assert.equal(await page.evaluate(() => window.dashboardSettings.schedule.end), 1440);
  await page.getByText("Уклони термин").click();
  await page.locator("#hours").getByText("Нема термина").waitFor();
  async function setLimits(vote, warning) {
    await page.locator("#limits input").first().fill(String(vote));
    await page.locator("#limits input").last().fill(String(warning));
    await page.getByText("Сачувај лимите").click();
    await page.waitForFunction(
      ([v, w]) =>
        window.dashboardSettings.limits.vote === v &&
        window.dashboardSettings.limits.warning === w,
      [vote, warning],
    );
  }
  await setLimits(3, 0);
  await setLimits(original.limits.vote, original.limits.warning);
  await page.getByText("Објави резултате сада").click();
  await page.getByText(/Резултати су објављени/).waitFor();
  await page.getByText(/Последња ручна објава/).waitFor();
  await page.evaluate(() => window.socket.close());
  await expectSiteViewers(0);
  // Exercise publication rollover with a simulated server clock, without
  // scheduling a real vote or touching the production results endpoint.
  await page.route("**/admin/analitika/data", (route) => route.abort());
  const midnight = Date.parse("2026-12-09T23:00Z");
  const at = (minutes) => midnight + minutes * 60000;
  let reads = 0;
  await page.route("**/api/assembly-results?*", (route) => {
    reads++;
    return route.fulfill({
      json: {
        scheduleRevision: reads === 1 ? 100 : 101,
        updatedAt: reads < 3 ? at(1090) : at(1100),
        nextAt: reads < 3 ? at(1100) : null,
      },
    });
  });
  async function advance(now, overrides = {}) {
    await page.evaluate(
      ({ now, midnight, overrides }) => {
        window.dashboardSettings = {
          notice: "",
          now,
          pending: false,
          schedule: {
            on: midnight,
            day: midnight,
            start: 1080,
            end: 1200,
            paused: false,
            revision: 101,
            used: 0,
            next: midnight + 1090 * 60000,
            ...overrides,
          },
        };
        window.dispatchEvent(new Event("dashboard-settings"));
      },
      { now, midnight, overrides },
    );
  }
  const refresh = page.getByText(/Следеће ажурирање резултата/);
  await advance(at(1080), { revision: 100, end: 1082, next: at(1082) });
  await refresh.filter({ hasText: "18:02" }).waitFor();
  await advance(at(1080));
  await refresh.filter({ hasText: "18:10" }).waitFor();
  assert.equal(reads, 0);
  const staleSnapshot = page.waitForResponse("**/api/assembly-results?*");
  await advance(at(1090));
  await staleSnapshot;
  await refresh.filter({ hasText: "Чека се потврда" }).waitFor();
  await advance(at(1091));
  await refresh.filter({ hasText: "18:20" }).waitFor();
  await advance(at(1100));
  await refresh.filter({ hasText: "Није заказано" }).waitFor();
  await advance(at(1101), { revision: 102, next: null, used: 12 });
  await refresh.filter({ hasText: "Дневни лимит је достигнут" }).waitFor();
  await advance(at(1102), { revision: 103, paused: true, next: null });
  await refresh.filter({ hasText: "Није заказано" }).waitFor();
  assert.equal(reads, 3);
  await page.setViewportSize({ width: 1280, height: 800 });
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 1280);
  await assertTimeLayout();
  assert.deepEqual(errors, []);
  console.log(
    "Verified mobile and desktop layout, LCD publish/clear and live schedule, pause and resume.",
  );
} finally {
  await browser.close();
}
