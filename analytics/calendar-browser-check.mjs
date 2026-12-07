// Isolated local Worker only. Exercise a real alarm with the dashboard closed.
import assert from "node:assert/strict";
import { chromium } from "playwright";
const base = "http://127.0.0.1:8788/admin/analitika";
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
await save([first]);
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
assert.deepEqual(current.queue, []);
await save([]);
console.log("Verified automatic Great Hall handoff");
