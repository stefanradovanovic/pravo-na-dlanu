// Isolated local Worker only. Exercise a real alarm with the dashboard closed.
import assert from "node:assert/strict";
import { chromium } from "playwright";
const base =
  "http://127.0.0.1:" +
  Number(process.env.ASSEMBLY_DASHBOARD_PORT ?? 8788) +
  "/admin";
const read = async () => (await (await fetch(base + "/data")).json()).settings;
async function save(calendar, status = 200) {
  const settings = await read();
  const response = await fetch(base + "/settings", {
    method: "POST",
    headers: {
      Origin: new URL(base).origin,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ...settings, operation: "calendar", calendar }),
  });
  assert.equal(response.status, status);
}
const original = await read();
assert.equal(original.schedule.on, 0, "Use an empty local calendar");
async function checkRecurrence() {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 320, height: 820 },
      timezoneId: "America/New_York",
    });
    page.setDefaultTimeout(10000);
    const button = (name) => page.getByRole("button", { name, exact: true });
    await page.goto(base);
    await button("Недељни распоред").click();
    assert.equal(await page.locator("#hours input[type=date]").count(), 0);
    const submit = button("Сачувај недељни распоред");
    assert.ok(await submit.isDisabled());
    await button("Пон").press("Space");
    await button("Сре").click();
    assert.equal(await page.evaluate(() => document.body.scrollWidth), 320);
    await submit.click();
    const edit = button("Измени недељни распоред");
    await edit.waitFor();
    await page.reload();
    await edit.click();
    assert.equal(await button("Пон").getAttribute("aria-pressed"), "true");
    assert.equal(await button("Сре").getAttribute("aria-pressed"), "true");
    await button("Сре").click();
    await submit.click();
    await edit.waitFor();
    const before = await read();
    assert.deepEqual(before.weekly.days, [0]);
    await button("Прескочи термин").click();
    await page.waitForFunction(
      (on) => window.dashboardSettings.weekly.on > on,
      before.weekly.on,
    );
    await edit.click();
    await button("Искључи понављање").click();
    await button("Недељни распоред").waitFor();
    assert.equal((await read()).weekly, null);
  } finally {
    await browser.close();
    await setWeekly(null);
    await save([]);
  }
}
async function setWeekly(weekly, status = 200) {
  const response = await fetch(base + "/settings", {
    method: "POST",
    headers: {
      Origin: new URL(base).origin,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ...(await read()), operation: "weekly", weekly }),
  });
  assert.equal(response.status, status);
}
await setWeekly({ days: [7], start: 0, end: 60 }, 400);
await checkRecurrence();
console.log(
  "Verified date-free weekly scheduling, editing, skipping and disabling",
);
const now = Date.now();
const format = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Belgrade",
  dateStyle: "short",
  timeStyle: "short",
});
const [date, time] = format.format(now).split(" ");
const minute = Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const noon = Date.parse(date + "T12:00Z");
const offset = Number(format.format(noon).slice(11, 13)) - 12;
const on = Date.parse(date + "T00:00Z") - offset * 3600000;
const end = minute + 2;
assert.ok(end < 1439, "Run away from midnight");
const first = { on, start: minute, end, paused: false },
  second = { on, start: end, end: end + 1, paused: false };
await setWeekly({
  days: [0, 1, 2, 3, 4, 5, 6],
  start: first.start,
  end: first.end,
});
await save([second, first]);
await save([first, { ...second, start: minute }], 409);
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 320, height: 820 },
    hasTouch: true,
  });
  page.setDefaultTimeout(6000);
  await page.goto(base);
  await page.locator(".calendar-row").nth(1).waitFor();
  await page.getByRole("button", { name: "Нови термин" }).click();
  await page
    .locator("input[type=date]")
    .fill(new Date(now + 7 * 86400000).toISOString().slice(0, 10));
  await page.getByRole("button", { name: "Закажи гласање" }).click();
  await page.locator(".calendar-row").nth(2).waitFor();
  await page.reload();
  await page
    .locator(".calendar-row")
    .nth(2)
    .getByRole("button", { name: "Уклони" })
    .click();
  await page.locator(".calendar-row").nth(2).waitFor({ state: "detached" });
  for (const room of ["Централни хол", "Кабинет председника", "Велика сала"]) {
    await page.getByRole("combobox", { name: "Просторија" }).click();
    await page.getByRole("option", { name: room }).click();
    await page.getByRole("heading", { name: room, exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.body.scrollWidth), 320);
  }
} finally {
  await browser.close();
}
console.log(
  "Verified room dropdown, ordering, persistence, removal and overlap rejection",
);
await new Promise((resolve) =>
  setTimeout(resolve, on + end * 60000 + 4000 - Date.now()),
);
const current = await read();
assert.equal(current.schedule.start, second.start);
assert.equal(current.queue.length, 1);
assert.equal(current.queue[0].on, current.weekly.on);
assert.ok(current.weekly.on > on);
await setWeekly(null);
await save([]);
console.log("Verified automatic Great Hall handoff");
