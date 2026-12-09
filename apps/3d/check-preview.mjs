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
const productionModel = "https://3d.pravonadlanu.com" + previewPath;
const directoryOrigin = new URL(process.argv[3] ?? main).origin;
const catalogUrl = new URL("/3d", directoryOrigin).href;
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
    if (
      !req
        .frame()
        .url()
        .startsWith(main + "/")
    ) {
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
  await original.goto(directoryOrigin + mainPath);
  await expect(
    original.getByRole("heading", { name: "Народни посланици" }),
  ).toBeVisible();
  await expect(original.locator("#mapa-poslanika")).toBeVisible();
  await expect(
    original.getByRole("link", { name: "Скупштина у 3Д" }),
  ).toHaveAttribute("href", /\/skupstina$/);
  await expect(
    original
      .getByRole("navigation", { name: "Главна навигација" })
      .getByRole("link", { name: "3Д модели", exact: true }),
  ).toHaveAttribute("href", "/3d");
  await original.close();
  await page.goto(catalogUrl);

  const scene = (tab) =>
    tab.locator("canvas.assembly-seat-scene[tabindex='0']");
  const officeHash = "#kabinet-predsednika";
  await expect(page.getByRole("heading", { name: "3Д модели" })).toBeVisible();
  const modelLink = page.getByRole("link", {
    name: "Народна скупштина",
    exact: true,
  });
  const reveal = modelLink.locator(".model-card-enter");
  const enterButton = reveal.locator(".model-card-enter-button");
  await expect(modelLink).toHaveAttribute("href", productionModel);
  await expect(enterButton).toHaveCSS("opacity", "0");
  await modelLink.hover();
  await expect
    .poll(() =>
      reveal.evaluate((node) => getComputedStyle(node, "::before").transform),
    )
    .toBe("none");
  await expect(enterButton).toHaveCSS("opacity", "1");
  await expect(enterButton).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(enterButton).toHaveText("Уђи у скупштину");
  await expect(modelLink.locator(".model-card-content")).toHaveCSS(
    "opacity",
    "0",
  );
  await modelLink.click();
  await expect(page).toHaveURL(productionModel);
  await page.goto(new URL(previewPath, base).href);
  await expect(scene(page)).toBeVisible({ timeout: 90_000 });
  await expect(page.locator("#mapa-poslanika")).toHaveCount(0);
  console.log("The 3D catalog opens the Great Hall directly.");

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
    const roomPath =
      room.hash === officeHash ? "/modeli/skupstina" : previewPath;
    await page.goto(new URL(roomPath + room.hash, base).href);
    await expect(page).toHaveURL(new URL(previewPath + room.hash, base).href);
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
      // The cabinet button casts a vote. Inspect it without activating it.
      const marker = page.locator(".assembly-hall-vote-marker");
      if (await marker.locator("a").count()) {
        await expect(marker.locator("a")).toHaveAttribute(
          "href",
          main + mainPath + room.hash,
        );
      } else {
        await expect(marker.locator("button")).toHaveText("Гласај");
      }
    }
    await page.keyboard.press("Escape");
    await expect(ranking).toBeHidden();
    console.log(
      room.title + ": " + candidates.length + " published vote totals matched.",
    );
  }

  const rankingRedirect = await fetch(new URL("/skupstina/rang-lista", base), {
    redirect: "manual",
  });
  assert.equal(rankingRedirect.status, 302);
  assert.equal(
    rankingRedirect.headers.get("location"),
    "/skupstina?view=rankings",
  );
  await page.goto(new URL("/skupstina#mapa-poslanika", base).href);
  await expect(page).toHaveURL(main + mainPath + "#mapa-poslanika");
  console.log(
    "Previous directory links open the directory; rankings stay in 3D.",
  );

  if (base.protocol === "https:") {
    const catalogRedirect = await fetch(base, { redirect: "manual" });
    assert.equal(catalogRedirect.status, 301);
    assert.equal(catalogRedirect.headers.get("location"), main + "/3d");
  }
  await page.goto(catalogUrl);
  await expect(page.getByRole("heading", { name: "3Д модели" })).toBeVisible();
  const card = page.getByRole("article", { name: "Народна скупштина" });
  const image = card.getByRole("img");
  await expect(image).toBeVisible();
  await expect
    .poll(() => image.evaluate((node) => node.naturalWidth))
    .toBeGreaterThan(0);
  for (const width of [832, 390]) {
    await page.setViewportSize({ width, height: 780 });
    const layout = await page.evaluate(() => {
      const bounds = (selector) =>
        document.querySelector(selector).getBoundingClientRect();
      const image = bounds(".model-card-preview");
      const content = bounds(".model-card-content");
      return {
        cardWidth: bounds(".model-card").width,
        scrollWidth: document.documentElement.scrollWidth,
        footerGap: bounds(".site-footer").top - bounds(".model-card").bottom,
        contentOverImage:
          content.top >= image.top &&
          content.right <= image.right &&
          content.bottom <= image.bottom,
      };
    });
    assert.equal(layout.scrollWidth, width);
    assert(layout.cardWidth <= 448, `Catalog card at ${width}px is too wide`);
    assert(
      layout.contentOverImage,
      `Catalog text should overlay the image at ${width}px`,
    );
    assert(
      layout.footerGap >= 48,
      `Catalog footer gap at ${width}px is too small`,
    );
  }
  console.log(
    "The catalog text overlays the model image with space above the footer.",
  );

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
