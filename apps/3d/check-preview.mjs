import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium, expect as playwrightExpect } from "@playwright/test";
import { ConvexHttpClient } from "convex/browser";
import { assemblyVotingWeek } from "../../src/lib/assembly-voting-week.ts";
import { speakerId } from "../../src/lib/assembly-presidium.ts";

const expect = playwrightExpect.configure({ timeout: 20_000 });
const base = new URL(process.argv[2] ?? "http://127.0.0.1:3001");
const main = "https://pravonadlanu.com";
const mainPath = "/institucije/skupstina";
const previewPath = "/skupstina";
const directory = JSON.parse(
  await readFile(
    new URL("../../content/assembly-directory.json", import.meta.url),
    "utf8",
  ),
);
const speaker = directory.members.find(({ id }) => id === speakerId);
assert(speaker);
const published = new ConvexHttpClient(
  "https://valuable-warbler-786.convex.cloud",
);

async function read(origin, path) {
  const response = await fetch(new URL(path, origin), {
    signal: AbortSignal.timeout(10_000),
  });
  assert(response.ok, `${origin}${path} returned ${response.status}`);
  return response.json();
}

const clock = await read(base, "/api/assembly-time");
assert(Number.isSafeInteger(clock.now));
const week = assemblyVotingWeek(clock.now).startsAt;
const resultsPath = `/api/assembly-results?term=${directory.term}&week=${week}&period=current`;
const [viewResults, mainResults, centralHall, office] = await Promise.all([
  read(base, resultsPath),
  read(main, resultsPath),
  published.query("hallPolls:current", {}),
  published.query("hallPolls:current", { room: "office" }),
]);
assert.equal(viewResults.weekStart, week);
assert.deepEqual(viewResults.totals, mainResults.totals);

const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
});
const votingRequests = [];

try {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 900 },
  });
  await context.route(/\/(hall-vote|assembly-ratings)(\?|$)/, (route) => {
    const req = route.request();
    if (!req.frame().url().startsWith(main + "/")) {
      votingRequests.push(req.method() + " " + req.url());
    }
    return route.abort();
  });

  let page = await context.newPage();
  const original = await context.newPage();
  const first = await page.goto(new URL(previewPath, base).href);
  assert.equal(first?.status(), 200);
  assert.match(
    first.headers()["content-security-policy"],
    /connect-src 'self' wss:\/\/valuable-warbler-786\.convex\.cloud/,
  );
  if (base.protocol === "https:") {
    assert.match(first.headers()["x-robots-tag"], /noindex/);
  }
  await original.goto(main + mainPath);
  for (const tab of [page, original]) {
    await expect(
      tab.getByRole("heading", { name: "Народни посланици" }),
    ).toBeVisible();
    await expect(tab.locator("#mapa-poslanika")).toBeVisible();
    await tab.evaluate(() => document.fonts.ready.then(() => true));
  }
  const style = async (tab) =>
    tab
      .locator(".assembly-page h1")
      .evaluate((node) => [
        getComputedStyle(node).fontFamily,
        getComputedStyle(node).fontSize,
        getComputedStyle(node).fontWeight,
      ]);
  assert.deepEqual(await style(page), await style(original));
  console.log("Assembly directory and heading styles match the main site.");
  await original.close();
  await page.close();
  page = await context.newPage();

  const scene = (tab) =>
    tab.locator("canvas.assembly-seat-scene[tabindex='0']");
  const officeHash = "#kabinet-predsednika";

  await page.goto(
    new URL(previewPath + "#sala-3d-poslanik-" + speaker.id, base).href,
  );
  const chamber = page.getByRole("dialog", { name: "Поглед са седишта" });
  await expect(scene(page)).toBeVisible({ timeout: 45_000 });
  await expect(
    chamber.locator(".assembly-seat-deputy canvas[role='img']"),
  ).toBeVisible();
  await expect(chamber.locator(".assembly-seat-deputy")).toHaveAttribute(
    "aria-label",
    speaker.name,
  );
  if (clock.schedule.start < clock.schedule.end && !clock.schedule.paused) {
    const gradeLink = chamber
      .locator(".assembly-seat-deputy a")
      .filter({ hasText: "Додели бодове" });
    if (await gradeLink.count()) {
      await expect(gradeLink).toHaveAttribute(
        "href",
        main + mainPath + "#sala-3d-poslanik-" + speaker.id,
      );
    }
  }
  console.log("The original chamber, deputy deep link and card render.");

  for (const room of [
    {
      hash: "#centralni-hol",
      title: "Централни хол",
      table: "Табела централног хола",
      poll: centralHall,
    },
    {
      hash: officeHash,
      title: "Кабинет председника",
      table: "Табела Кабинета председника",
      poll: office,
    },
  ]) {
    await page.close();
    page = await context.newPage();
    await page.goto(new URL(previewPath + room.hash, base).href);
    await expect(
      page.getByRole("dialog", { name: room.title, exact: true }),
    ).toBeVisible();
    await expect(scene(page)).toBeVisible({ timeout: 45_000 });
    const poll = room.poll;
    if (!poll) continue;
    const open = page.getByRole("dialog", { name: room.title, exact: true });
    const rankingButton = open.getByRole("button", {
      name: "Табела",
      exact: true,
    });
    await rankingButton.click();
    const ranking = page.getByRole("dialog", { name: room.table, exact: true });
    await expect(ranking).toBeVisible();
    const table = ranking.getByRole("table", { name: "Табела по гласовима" });
    const candidates = poll.options.filter(({ votes }) => votes > 0);
    for (const { label, votes } of candidates) {
      const row = table.getByRole("row").filter({
        has: page.getByRole("button", { name: label, exact: true }),
      });
      await expect(row.getByRole("cell").last()).toHaveText(
        new Intl.NumberFormat("sr-Cyrl-RS").format(votes),
      );
    }
    if (!candidates.length)
      await expect(table).toContainText("Још нема гласова.");
    if (poll.status === "open") {
      await expect(
        page.locator(".assembly-hall-vote-marker a"),
      ).toHaveAttribute("href", main + mainPath + room.hash);
    }
    await page.keyboard.press("Escape");
    await expect(ranking).toBeHidden();
    console.log(
      room.title + ": " + candidates.length + " published vote totals matched.",
    );
  }

  await page.setViewportSize({ width: 390, height: 780 });
  await page.goto(new URL(previewPath + "/rang-lista", base).href);
  await expect(page.getByRole("tab", { name: "Ова недеља" })).toBeVisible();
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    390,
  );
  console.log("Mobile rankings verified.");

  await page.goto(new URL(previewPath + officeHash, base).href);
  const originalOffice = await context.newPage();
  await originalOffice.goto(main + mainPath + officeHash);
  const officeHeader = (tab) =>
    tab.locator(".assembly-seat-view-header").evaluate((header) => {
      const title = header.querySelector(".ui-dialog-title");
      const titleStyle = getComputedStyle(title.parentElement);
      const bannerStyle = getComputedStyle(
        header.querySelector(".support-banner"),
      );
      return {
        title: title.textContent,
        titlePosition: titleStyle.position,
        titleOverflow: titleStyle.overflow,
        titleWidth: titleStyle.width,
        bannerFontSize: bannerStyle.fontSize,
        bannerLineHeight: bannerStyle.lineHeight,
      };
    });
  for (const width of [1366, 390]) {
    for (const tab of [originalOffice, page]) {
      await tab.setViewportSize({ width, height: 900 });
      await tab.evaluate(() => document.fonts.ready.then(() => true));
    }
    await expect
      .poll(() => officeHeader(page), { message: `Room header at ${width}px` })
      .toEqual(await officeHeader(originalOffice));
  }
  console.log(
    "President’s Office title visibility and banner styles match on desktop and mobile.",
  );
  assert.deepEqual(votingRequests, []);
  console.log("Preview made no requests to the voting endpoints.");
} finally {
  await browser.close();
}
