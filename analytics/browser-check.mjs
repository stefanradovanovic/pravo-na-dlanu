// Run against npm run dev on port 8788 with isolated local storage.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
const browser = await chromium.launch();
try {
  const port = process.env.ASSEMBLY_DASHBOARD_PORT || 8788;
  const origin = `http://127.0.0.1:${port}`;
  const url = origin + "/admin/analitika";
  const {
    outputFiles: [presence],
  } = await build({
    stdin: {
      contents: `import { subscribeAssemblyLive } from "../src/lib/site-presence";
        window.notices = [];
        subscribeAssemblyLive(({ notice, schedule }) => {
          window.notices.push(notice);
          if (schedule) window.lastAssemblySchedule = schedule;
        });`,
      resolveDir: fileURLToPath(new URL(".", import.meta.url)),
      loader: "js",
    },
    bundle: true,
    write: false,
    define: {
      "process.env.NEXT_PUBLIC_ASSEMBLY_VIEW_ONLY": "undefined",
      "process.env.NEXT_PUBLIC_ASSEMBLY_MODEL_URL": "undefined",
      "process.env.NEXT_PUBLIC_ASSEMBLY_PREVIEW_PORT": JSON.stringify(
        String(port),
      ),
    },
  });
  async function openPublicTab(tab) {
    await tab.goto(origin + "/api/assembly-time");
    await tab.addScriptTag({ content: presence.text });
    await tab.waitForFunction(() => window.notices.includes(""));
  }
  const context = await browser.newContext({
    locale: "en-US",
    viewport: { width: 320, height: 810 },
  });
  const page = await context.newPage();
  const owner = await context.newPage();
  const visitor = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openPublicTab(owner);
  const ownerReconnect = owner.waitForEvent("websocket", (socket) =>
    socket.url().endsWith("/api/assembly-live"),
  );
  await page.goto(url);
  const select = id => page.locator(`aside nav a[href="#${id}"]`).click();
  await select("message");
  await page.locator("#notice").waitFor();
  assert.equal(
    await page.getByRole("textbox", { name: "Нова порука" }).getAttribute("id"),
    "notice",
  );
  await ownerReconnect;
  function expectSiteViewers(count) {
    return page.waitForFunction(
      (expected) =>
        document.querySelector("#site-viewers").textContent === expected,
      String(count),
    );
  }
  await expectSiteViewers(0);
  const cookie = (await page.context().cookies()).find(
    ({ name }) => name === "pnd_dashboard_presence",
  );
  assert.equal(cookie.path, "/api/assembly-live");
  assert.equal(cookie.httpOnly, true);
  await openPublicTab(visitor);
  await expectSiteViewers(1);
  assert.equal(await page.getByRole("navigation").count(), 1);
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
  await select("hours");
  await assertTimeLayout();
  for (const field of [startTime, endTime]) {
    const segments = field.getByRole("spinbutton");
    assert.equal(await segments.count(), 2);
    assert.equal(await segments.first().getAttribute("aria-valuemax"), "23");
    assert.equal(await segments.last().getAttribute("aria-valuemax"), "59");
  }
  await page.evaluate(() => {
    window.scheduleChannel = new BroadcastChannel("assembly-schedule");
    window.scheduleChannel.onmessage = ({ data }) => {
      window.confirmedSchedule = data;
    };
  });
  await select("message");
  await page.fill("#notice", "Пробна порука");
  await page.getByText("Објави поруку", { exact: true }).click();
  for (const tab of [owner, visitor]) {
    await tab.waitForFunction(() => window.notices.includes("Пробна порука"));
  }
  await page.getByText("Уклони поруку", { exact: true }).click();
  await owner.waitForFunction(() => window.notices.at(-1) === "");

  async function enterTime(field, time) {
    await field.getByRole("spinbutton", { name: "сат", exact: true }).focus();
    for (const digit of time.replace(":", "")) await page.keyboard.press(digit);
  }
  async function schedule(start, end) {
    await enterTime(startTime, start);
    await enterTime(endTime, end);
    await page.getByRole("button",{name:/^(Закажи за данас|Сачувај термин)$/}).click();
    await page.waitForFunction(
      (start) => window.dashboardSettings.schedule.start === start,
      Number(start.slice(0, 2)) * 60 + Number(start.slice(3)),
    );
  }
  await select("hours");
  await schedule("14:15", "17:15");
  await page.waitForFunction(
    () => window.confirmedSchedule?.schedule.start === 855,
  );
  const confirmed = await page.evaluate(() => window.confirmedSchedule);
  assert.equal(confirmed.schedule.end, 1035);
  assert.ok(Number.isSafeInteger(confirmed.now));
  assert.ok(Number.isSafeInteger(confirmed.received));
  await select("site-usage");
  const siteLimit = page.getByRole("spinbutton", {
    name: "Заједнички лимит оцена и опомена",
  });
  assert.ok(await siteLimit.getAttribute("aria-describedby"));
  await siteLimit.fill("1234");
  await page.getByRole("button", { name: "Сачувај лимит за цео сајт" }).click();
  await page.waitForFunction(
    () => window.dashboardSettings.siteUsage.limit === 1234,
  );
  await select("hours");
  await enterTime(endTime, "13:30");
  assert.ok(await page.getByRole("button",{name:"Сачувај термин"}).isDisabled());
  assert.equal(await endTime.getAttribute("aria-invalid"), "true");
  await page.locator("#hours").getByText("Одустани").click();
  await page.getByText("Паузирај гласање").click();
  await page.getByText("Настави по распореду").waitFor();
  const d = await (await page.request.get(url + "/data")).json();
  assert.equal(d.settings.schedule.paused, true);
  assert.equal(d.settings.schedule.end, 1035);
  assert.deepEqual(Object.keys(d).sort(), ["now", "settings"]);
  await page.getByText("Настави по распореду").click();
  await page.getByText("Паузирај гласање").waitFor();
  const previousWindow = await page.evaluate(
    () => window.dashboardSettings.schedule.windowId,
  );
  await enterTime(endTime, "17:45");
  await page.getByText(/искоришћени лимити остају у истом термину/).waitFor();
  await page.getByRole("button", { name: "Продужи гласање" }).click();
  await page.waitForFunction(
    () =>
      window.confirmedSchedule?.schedule.end === 1065 &&
      window.confirmedSchedule.schedule.extended,
  );
  await visitor.waitForFunction(
    () =>
      window.lastAssemblySchedule?.end === 1065 &&
      window.lastAssemblySchedule.publicationInterval === 15 &&
      window.lastAssemblySchedule.extended,
  );
  assert.equal(
    await page.evaluate(() => window.confirmedSchedule.schedule.windowId),
    previousWindow,
  );
  assert.equal(
    await page.evaluate(() => window.dashboardSettings.siteUsage.limit),
    1234,
  );
  await select("publish");
  const results = page.getByRole("region", { name: "Резултати Велике сале" });
  const scheduledBeforePublish = await page.evaluate(() => window.dashboardSettings.schedule);
  const previouslyPublished = await page.evaluate(() => window.dashboardSettings.publishedAt ?? 0);
  const publication = page.waitForResponse((response) =>
    response.url().endsWith("/admin/analitika/settings") &&
    response.request().method() === "POST" &&
    response.request().postDataJSON().operation === "publish",
  );
  await results.getByRole("button", { name: "Објави пресек сада" }).click();
  assert.equal((await publication).status(), 200);
  await results.getByText(/Резултати су објављени/).waitFor();
  await results.getByText(/Последњи ручни пресек/).waitFor();
  await visitor.waitForFunction(
    (previous) => window.lastAssemblySchedule.publishedAt > previous,
    previouslyPublished,
  );
  assert.deepEqual(
    await page.evaluate(() => window.dashboardSettings.schedule),
    scheduledBeforePublish,
  );
  const cadence = results.getByRole("spinbutton", { name: "Пресек гласања (минути)" });
  const saveCadence = results.getByRole("button", { name: "Сачувај интервал" });
  assert.equal(await cadence.inputValue(), "");
  await cadence.fill("9");
  assert.ok(await saveCadence.isDisabled());
  await cadence.fill("15");
  await cadence.press("Enter");
  await visitor.waitForFunction(() => window.lastAssemblySchedule.refreshMinutes === 15);
  await page.reload();
  await cadence.waitFor();
  assert.equal(await cadence.inputValue(), "15");
  const cadenceSaved = await page.evaluate(() => window.dashboardSettings);
  for (const key of ["windowId", "on", "start", "end", "paused"])
    assert.equal(cadenceSaved.schedule[key], scheduledBeforePublish[key]);
  assert.equal(cadenceSaved.siteUsage.limit, 1234);
  assert.ok(cadenceSaved.publishedAt > previouslyPublished);
  await page.evaluate(() => {
    window.scheduleChannel = new BroadcastChannel("assembly-schedule");
    window.scheduleChannel.onmessage = ({ data }) => { window.confirmedSchedule = data; };
  });
  await cadence.fill("");
  await saveCadence.click();
  await visitor.waitForFunction(() => window.lastAssemblySchedule.refreshMinutes === undefined);
  await select("hours");
  await schedule("18:00", "00:00");
  assert.equal(
    await page.evaluate(() => window.dashboardSettings.schedule.end),
    1440,
  );
  assert.equal(
    await page.evaluate(() => window.dashboardSettings.schedule.extended),
    undefined,
  );
  async function setLimits(vote, warning) {
    await page.locator("#limits input").first().fill(String(vote));
    await page.locator("#limits input").last().fill(String(warning));
    await page.getByText("Сачувај лимите").click();
    await page.waitForFunction(
      ([v, w]) =>
        window.confirmedSchedule?.schedule.limits.vote === v &&
        window.confirmedSchedule?.schedule.limits.warning === w,
      [vote, warning],
    );
    await visitor.waitForFunction(
      ([v, w]) =>
        window.lastAssemblySchedule?.limits.vote === v &&
        window.lastAssemblySchedule?.limits.warning === w,
      [vote, warning],
    );
  }
  await select("limits");
  await setLimits(3, 0);
  await setLimits(original.limits.vote, original.limits.warning);
  await select("hours");
  await page.getByText("Уклони термин").click();
  await page
    .locator("#hours")
    .getByText("Тренутно нема заказаног гласања.")
    .waitFor();
  const date=page.locator('#hours input[type=date]');
  const future=new Date(Date.now()+7*86400000).toISOString().slice(0,10);
  await date.fill(future);
  await page.getByRole("button",{name:"Закажи гласање"}).click();
  await page.locator("#hours").getByText(/^Заказано ·/).waitFor();
  await page.reload();
  await page.locator("#hours").getByText(/^Заказано ·/).waitFor();
  assert.equal(await date.inputValue(),future);
  await page.getByText("Уклони термин").click();
  await page.waitForFunction(()=>window.dashboardSettings.schedule.on===0);
  await visitor.close();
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
  await select("publish");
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
  const sidebar = page.getByRole("navigation", {
    name: "Одељци контролне табле",
  });
  await sidebar.getByRole("link", { name: "Обавештење" }).click();
  assert.equal(new URL(page.url()).hash, "#message");
  await sidebar
    .locator('a[href="#message"][aria-current="location"]')
    .waitFor();
  await select("hours");
  await assertTimeLayout();
  // The selected option must never move the popup over the room trigger.
  for (const width of [320, 1280]) {
    const mobile = width === 320;
    const tab = await browser.newPage({
      viewport: { width, height: 800 },
      hasTouch: mobile,
    });
    await tab.goto(url);
    const trigger = tab.getByRole("combobox", { name: "Просторија" });
    const menu = tab.getByRole("listbox");
    const activate = (locator) => mobile ? locator.tap() : locator.click();
    for (const name of ["Централни хол", "Кабинет председника", "Велика сала"]) {
      await trigger.waitFor();
      const before = await trigger.boundingBox();
      await activate(trigger);
      await menu.waitFor();
      const popup = await menu.boundingBox();
      assert.deepEqual(await trigger.boundingBox(), before);
      assert.ok(popup.y >= before.y + before.height);
      assert.ok(Math.abs(popup.x - before.x) < 1);
      assert.ok(Math.abs(popup.width - before.width) < 1);
      await activate(tab.getByRole("option", { name, exact: true }));
      await tab.getByRole("heading", { name, exact: true }).waitFor();
      assert.equal(await trigger.innerText(), name);
      assert.equal(await tab.evaluate(() => window.scrollY), 0);
    }
    await tab.close();
  }
  assert.deepEqual(errors, []);
  console.log(
    "Verified dashboard layout, owner exclusion, public presence, notices and voting controls.",
  );
} finally {
  await browser.close();
}
