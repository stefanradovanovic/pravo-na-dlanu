// Isolated local preview only. Restore the original schedule even on failure.
import { chromium, expect } from "@playwright/test";
const browser = await chromium.launch();
const page = await browser.newPage({ reducedMotion: "reduce" });
// Check the string drawn into the balcony texture as well as its accessible copy.
await page.addInitScript(() => {
  const draw = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (value, ...args) {
    if (value.startsWith("Гласање је ")) window.lastVotingCaption = value;
    return draw.call(this, value, ...args);
  };
});
const caption = () => page.evaluate(() => window.lastVotingCaption);
const admin = "http://127.0.0.1:8788/admin/analitika";
async function read() {
  return (await (await fetch(admin + "/data")).json()).settings;
}
async function save(schedule, notice) {
  const current = await read();
  const response = await fetch(admin + "/settings", {
    method: "POST",
    headers: {
      Origin: new URL(admin).origin,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ...current, schedule, notice }),
  });
  expect(response.ok).toBeTruthy();
}
const old = await read();
const { votingDay } = await import("../src/lib/assembly-voting-week.ts");
const allDay = {
  on: votingDay(Date.now()).startsAt,
  start: 0,
  end: 1440,
  paused: false,
};
try {
  await save(allDay, "Пробно обавештење");
  await page.goto("http://127.0.0.1:3006/institucije/skupstina#mapa-poslanika");
  const modal = page.getByRole("dialog", { name: "Време гласања" });
  await page
    .getByRole("button", { name: "Време гласања" })
    .click({ timeout: 15000 });
  const message = "Гласање је отворено до 24:00. · Пробно обавештење";
  await expect(modal.getByText(message, { exact: true })).toBeVisible();
  await modal.getByRole("button", { name: "Затвори" }).click();
  await page.getByRole("radio", { name: "Бодирога Дејан" }).press("Enter");
  const vote = page.getByRole("button", { name: "Оцени рад", exact: true });
  const warning = page.getByRole("button", { name: "Изреци опомену" });
  await expect(vote).toBeVisible({ timeout: 20000 });
  await expect(warning).toBeVisible();
  const balcony = page.locator(".assembly-seat-view p.sr-only");
  await expect(balcony).toHaveText(message);
  await expect.poll(caption, { timeout: 30000 }).toBe(message);
  await save({ ...allDay, paused: true }, "Пробно обавештење");
  await expect(modal).toBeVisible();
  await expect(vote).toHaveCount(0);
  await expect(warning).toHaveCount(0);
  const paused = "Гласање је привремено паузирано. · Пробно обавештење";
  await expect(modal.getByText(paused, { exact: true })).toBeVisible();
  await expect(balcony).toHaveText(paused);
  await expect.poll(caption).toBe(paused);
  await save(allDay, "");
  await expect(modal).toBeHidden();
  await expect(vote).toBeVisible();
  await expect(warning).toBeVisible();
  console.log(
    "Verified matching modal and balcony notices, live pause and resume without a reload.",
  );
} finally {
  await save(old.schedule, old.notice);
  await browser.close();
}
