// Isolated local preview only. Restore the original schedule even on failure.
import { chromium, expect } from "@playwright/test";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
const browser = await chromium.launch();
const context = await browser.newContext({ reducedMotion: "reduce" });
const page = await context.newPage();
// Check the string drawn into the balcony texture as well as its accessible copy.
await page.addInitScript(() => {
  const draw = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (value, ...args) {
    if (value.startsWith("ГЛАСАЊЕ ЈЕ ")) window.lastVotingCaption = value;
    return draw.call(this, value, ...args);
  };
});
const caption = () => page.evaluate(() => window.lastVotingCaption);
const admin = `http://127.0.0.1:${process.env.ASSEMBLY_DASHBOARD_PORT || 8788}/admin/analitika`;
const origin = process.env.VOTING_BROWSER_ORIGIN ?? "http://127.0.0.1:3006";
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
  await page.goto(origin + "/institucije/skupstina#mapa-poslanika");
  const modal = page.getByRole("dialog", { name: "Време гласања" });
  const message = "Гласање је отворено до 00:00. · Пробно обавештење";
  await expect(modal).toBeHidden();
  await expect(page.getByRole("button", { name: "Време гласања" })).toHaveCount(
    0,
  );
  await page.getByRole("radio", { name: "Бодирога Дејан" }).press("Enter");
  const vote = page.getByRole("button", { name: "Оцени рад", exact: true });
  const warning = page.getByRole("button", { name: "Изреци опомену" });
  await expect(vote).toBeVisible({ timeout: 20000 });
  await expect(warning).toBeVisible();
  const balcony = page.locator(".assembly-seat-view p.sr-only");
  await expect(balcony).toHaveText(message);
  await expect
    .poll(caption, { timeout: 30000 })
    .toBe(message.toLocaleUpperCase("sr-Cyrl"));
  await save({ ...allDay, paused: true }, "Пробно обавештење");
  await expect(modal).toBeVisible();
  await expect(vote).toHaveCount(0);
  await expect(warning).toHaveCount(0);
  const paused = "Гласање је привремено паузирано. · Пробно обавештење";
  await expect(modal.getByText(paused, { exact: true })).toBeVisible();
  await expect(balcony).toHaveText(paused);
  await expect.poll(caption).toBe(paused.toLocaleUpperCase("sr-Cyrl"));
  await save(allDay, "");
  await expect(modal).toBeHidden();
  await expect(vote).toBeVisible();
  await expect(warning).toBeVisible();
  const fixtureKey = process.env.VOTING_USAGE_FIXTURE_KEY;
  if (fixtureKey) {
    const rule = await read();
    const revision = rule.schedule.siteLimitRevision ?? 0;
    async function confirm(siteUsage) {
      const response = await fetch(new URL("/api/assembly-time", admin), {
        method: "POST",
        headers: {
          Authorization: "Bearer " + fixtureKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ siteUsage }),
      });
      expect(response.status).toBe(204);
    }
    const counts = {
      windowId: rule.schedule.windowId ?? 0,
      windowOn: rule.schedule.on,
      revision,
      limit: 3000,
      vote: 3,
      warning: 2,
      confirmedAt: Date.now(),
    };
    await confirm(counts);
    const dashboard = await context.newPage();
    await dashboard.setViewportSize({ width: 375, height: 810 });
    const { outputFiles } = await build({
      stdin: {
        contents:
          'import "./controls.jsx"; import { createAgent } from "@ui-sdk/react/agent"; window.testAgent = createAgent();',
        resolveDir: fileURLToPath(new URL(".", import.meta.url)),
      },
      bundle: true,
      jsx: "automatic",
      define: { "process.env.NODE_ENV": '"production"' },
      write: false,
    });
    await dashboard.route("**/controls.js", (route) =>
      route.fulfill({
        contentType: "text/javascript",
        body: outputFiles[0].text,
      }),
    );
    await dashboard.goto(admin+"#site-usage");
    const section = dashboard.locator("#site-usage");
    const limitInput = section.getByLabel("Заједнички лимит оцена и опомена");
    const saveCap = section.getByRole("button", {
      name: "Сачувај лимит за цео сајт",
    });
    await expect(section.locator("dd")).toHaveText([
      "3",
      "2",
      "5",
      "3.000",
      "2.995",
    ]);
    await expect(section.getByRole("status")).toContainText("Последња потврда");
    expect(await dashboard.evaluate(() => document.body.scrollWidth)).toBe(375);
    const entered = await dashboard.evaluate(async () => {
      const agent = window.testAgent;
      const ref = "Заједнички лимит оцена и опомена";
      return agent.act({ steps: [{ ref, action: "setValue", args: ["5"] }] });
    });
    expect(entered.ok, entered.error?.message).toBe(true);
    await expect(limitInput).toHaveValue("5");
    await saveCap.press("Enter");
    await expect(section.locator("dd")).toHaveText(["3", "2", "5", "5", "0"]);
    await page.bringToFront();
    await expect(modal).toBeVisible();
    await expect(vote).toHaveCount(0);
    await expect(warning).toHaveCount(0);
    await expect(balcony).toContainText("лимит оцена и опомена за овај термин");
    await expect(modal).toContainText("лимит оцена и опомена за овај термин");

    async function updateCap(limit, remaining) {
      await dashboard.getByRole("link",{name:"Лимит сајта"}).click();
      await limitInput.fill(String(limit));
      await saveCap.click();
      await expect(section.locator("dd")).toHaveText([
        "3",
        "2",
        "5",
        String(limit),
        String(remaining),
      ]);
    }
    await updateCap(8, 3);
    await page.bringToFront();
    await expect(modal).toBeHidden();
    await expect(vote).toBeVisible();
    await expect(warning).toBeVisible();
    await confirm({ ...counts, vote: 3000, confirmedAt: Date.now() });
    await expect(balcony).toHaveText("Гласање је отворено до 00:00.");

    await dashboard.getByRole("link",{name:"Време гласања"}).click();
    await dashboard.getByRole("button", { name: "Паузирај гласање" }).click();
    await expect(
      dashboard.getByRole("button", { name: "Настави по распореду" }),
    ).toBeVisible();
    await updateCap(9, 4);
    await page.bringToFront();
    await expect(modal).toContainText("Гласање је привремено паузирано.");
    await expect(vote).toHaveCount(0);
    await expect(warning).toHaveCount(0);
    await dashboard.getByRole("link",{name:"Време гласања"}).click();
    await dashboard.getByRole("button", { name: "Уклони термин" }).click();
    await expect(limitInput).toBeDisabled();
    await dashboard.getByRole("button", { name: "Закажи за данас" }).click();
    await expect(section.locator("dd")).toHaveText([
      "0",
      "0",
      "0",
      "3.000",
      "3.000",
    ]);
    await page.bringToFront();
    await expect(vote).toBeVisible();
    await confirm({ ...counts, vote: 3000, confirmedAt: Date.now() });
    await expect(balcony).toHaveText("Гласање је отворено до 00:00.");
    await dashboard.close();
  }
  console.log(
    "Verified matching modal and balcony notices, live pause and resume without a reload." +
      (fixtureKey
        ? " Verified cap edits, retained usage, stale confirmations and public synchronization."
        : ""),
  );
} finally {
  await save(old.schedule, old.notice);
  await browser.close();
}
