import { test, expect } from "@playwright/test";
import { timelineSchema } from "../../src/lib/timeline-model";
import { relatedById, stories } from "../../src/lib/news";
import { newsReactions } from "../../src/lib/news-reactions.mjs";
import data from "../../content/political-timeline.json" with { type: "json" };

test("news loads older hours on scroll and switches days without stacking them", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/vesti");
  await expect(page.locator(".news-comment-link").first()).toBeVisible();
  const days = page.locator(".timeline-day[id]");
  await expect(days).toHaveCount(1);
  const rows = days.locator(".timeline-event");
  const initial = await rows.count();
  const theme = page.getByRole("button", { name: "Тамна тема" });
  await theme.click();
  await expect(theme).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("html")).not.toHaveAttribute("data-changing-theme", "");
  await page.getByRole("button", { name: "Прикажи још", exact: true }).scrollIntoViewIfNeeded();
  await expect.poll(() => rows.count()).toBeGreaterThan(initial);
  if (page.viewportSize()!.width <= 900)
    await page.getByRole("button", { name: "Изабери датум" }).click();
  const previous = page.locator('.page-index:visible a[href^="#dan-"]').nth(1);
  const href = await previous.getAttribute("href");
  await previous.click();
  await expect(days).toHaveCount(1);
  await expect(days).toHaveId(href!.slice(1));
});

test("an empty discussion opens the composer directly and publishes once", async ({ page }) => {
  const posts: string[] = [];
  await page.route("**/discussion", async route => {
    const { action, stories, value } = route.request().postDataJSON();
    if (action === "comment") posts.push(value);
    const summary = { total: posts.length, counts: {}, mine: null };
    const comments = posts.map((body, id) => ({
      id, body, own: true, created: Date.now(), score: 0,
    }));
    const json = action === "totals"
      ? Object.fromEntries(stories.map((id: string) => [id, summary]))
      : { ...summary, comments };
    await route.fulfill({ json, headers: { "Access-Control-Allow-Origin": "*" } });
  });
  await page.goto("/vesti");
  const row = page.locator(".timeline-event").first();
  const write = row.getByRole("button", { name: /^Коментари/ });
  await expect(write).toHaveAccessibleName("Коментари 0");
  await write.click();
  const dialog = page.getByRole("dialog", { name: "Коментар", exact: true });
  const field = dialog.getByRole("textbox", { name: "Ваш коментар" });
  await expect(field).toBeFocused();
  const close = dialog.getByRole("button", { name: "Затвори" });
  await expect(close).toHaveCSS("width", "28px");
  await expect(close).toHaveCSS("height", "28px");
  await expect(dialog).not.toContainText(await row.locator("h4").innerText());
  const submit = dialog.getByRole("button", { name: "Објави" });
  await expect(submit).toBeDisabled();
  await field.fill("Пробни коментар");
  await submit.click();
  await expect(dialog).toBeHidden();
  const posted = row.locator("details[open] .news-comment[data-own] p");
  await expect(posted).toHaveText("Пробни коментар");
  await expect(posted).toBeInViewport();
  await expect(posted).toHaveCSS("padding-top", "0px");
  const commentIcon = await row.locator(".news-comment-link svg").boundingBox();
  const voteIcon = await row.locator(".news-votes svg").first().boundingBox();
  expect(commentIcon!.x).toBeCloseTo(voteIcon!.x, 1);
  const related = row.locator(".news-related strong");
  if (await related.count()) {
    const heading = await related.boundingBox();
    expect(commentIcon!.x).toBeCloseTo(heading!.x, 1);
  }
  await expect(row.locator(".news-comment-link")).toHaveAccessibleName("Коментари 1");
  expect(posts).toEqual(["Пробни коментар"]);
});

test("discussion opens independently and preserves a draft across reactions", async ({ page }) => {
  let reacted = false;
  await page.route("**/discussion", async route => {
    const { action, stories, value } = route.request().postDataJSON();
    if (action === "react" && value === "support") reacted = true;
    const summary = {
      total: 1,
      counts: { important: 0, support: reacted ? 1 : 0, concern: 0 },
      mine: reacted ? "support" : null,
    };
    const json = action === "totals"
      ? Object.fromEntries(stories.map((id: string) => [id, summary]))
      : { ...summary, comments: [{ id: 1, nickname: "Мира", body: "Постојећи коментар", created: Date.now() }] };
    await route.fulfill({ json, headers: { "Access-Control-Allow-Origin": "*" } });
  });
  await page.goto("/vesti");
  const row = page.locator(".timeline-event").first();
  const comments = row.getByRole("button", { name: "Коментари 1" });
  await expect(comments).toBeVisible();
  await expect(row.locator(".news-emoji")).toHaveCount(0);
  await comments.click();
  const dialog = page.getByRole("dialog", { name: "Коментар", exact: true });
  const field = dialog.getByRole("textbox", { name: "Ваш коментар" });
  const existing = dialog.getByText("Постојећи коментар");
  await expect(existing).toBeVisible();
  expect((await existing.boundingBox())!.y).toBeLessThan((await field.boundingBox())!.y);
  await expect(row.locator(".news-details")).toHaveCount(0);
  await field.fill("Текст у припреми");
  const viewport = page.viewportSize()!;
  if (viewport.width <= 580) {
    await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
      "content",
      /interactive-widget=resizes-content/,
    );
    // Simulate the remaining layout space with the Android keyboard open.
    await page.setViewportSize({ ...viewport, height: 360 });
    await expect(field).toBeInViewport({ ratio: 1 });
    await expect(dialog.getByRole("button", { name: "Објави" })).toBeInViewport({ ratio: 1 });
    await page.setViewportSize(viewport);
  }
  await page.getByRole("textbox", { name: "Надимак" }).fill("Мира");
  await expect(field).toBeVisible();
  await page.keyboard.press("Escape");
  await row.locator("summary").click();
  const trigger = row.locator(".news-detail-bar").getByRole("button", { name: "Још реакција" });
  await expect(row.locator(".news-comment p")).toHaveText("Постојећи коментар");
  await trigger.click();
  await expect(field).toBeHidden();
  const picker = page.getByRole("dialog", { name: "Још реакција" });
  await expect(picker.getByRole("button")).toHaveCount(Object.keys(newsReactions).length);
  await expect(picker.locator("small")).toHaveCount(0);
  for (const [icon, name] of Object.values(newsReactions)) {
    if (!icon.startsWith("/")) continue;
    await expect(picker.getByRole("button", { name })).toBeVisible();
  }
  await picker.getByRole("button", { name: "Подржавам", exact: true }).click();
  await expect(picker).toBeHidden();
  const reaction = row.getByRole("button", { name: /Подржавам ·/ });
  await expect(row.getByRole("button", { name: /^Коментари/ })).toBeVisible();
  await expect(reaction).toHaveText("👍1");
  await expect(reaction).toBeVisible();
  await row.locator("summary").click();
  await expect(trigger).toHaveCSS("opacity", "0.5");
  await row.getByRole("button", { name: "Још реакција" }).click();
  await expect(picker.getByRole("button", { name: "Подржавам" })).toBeDisabled();
  await expect(picker.getByRole("button", { name: "Важно" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(reaction).toHaveCount(0);
  await expect(trigger).toBeVisible();
  await row.getByRole("button", { name: /^Коментари/ }).click();
  await expect(page.getByRole("textbox", { name: "Надимак" })).toHaveValue("Мира");
  await expect(field).toHaveValue("Текст у припреми");
  await dialog.getByRole("button", { name: "Затвори" }).click();
  await row.locator("summary").click();
  await expect(field).toBeHidden();
  await expect(row.locator(".news-emoji")).toHaveCount(1);
  await expect(reaction).toHaveText("👍1");
  await expect(reaction).toHaveAttribute("aria-pressed", "true");
  await expect(reaction).toBeDisabled();
  const collapsedPicker = row.locator(".news-comment-link + button");
  await expect(collapsedPicker).toHaveAccessibleName("Још реакција");
  await expect(collapsedPicker).toHaveCSS("opacity", "0.5");
  await row.locator("summary").click();
  await row.getByRole("button", { name: /^Коментари/ }).click();
  await expect(reaction).toHaveCount(0);
  await expect(field).toHaveValue("Текст у припреми");
});

test("news controls and the archive keep touch targets on mobile", async ({
  page,
  isMobile,
}) => {
  await page.goto("/vesti");
  await expect(page.locator(".news-tools")).toBeVisible();
  const expandable = page.locator(".timeline-event:has(summary)").first();
  const headline = expandable.locator("h4");
  const phone = page.viewportSize()!.width <= 580;
  await expect(headline).toHaveCSS("font-size", phone ? "14px" : "16px");
  await expect(headline).toHaveCSS("font-weight", "500");
  await expect(headline).toHaveCSS("line-height", phone ? "17.5px" : "20px");
  const nextStory = page.locator(".timeline-event + .timeline-event").first();
  await expect(nextStory).toHaveCSS("padding-block", "8px");
  const hour = page.getByRole("heading", { name: /^\d{2}ч$/ }).first();
  await expect(hour).toHaveCSS("font-size", isMobile ? "12px" : "14px");
  await expect(hour).toHaveCSS("font-weight", "400");
  await expect(hour).toHaveCSS("padding-block", "0px");
  const marker = hour.locator("span");
  await expect(marker).toHaveCSS("font-size", "12px");
  await expect(marker).toHaveCSS("border-width", "0px");
  await expect(marker).toHaveCSS("width", "32px");
  await expect(marker).toHaveCSS("height", "16.5px");
  const offset = await marker.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const divider = el.parentElement!.getBoundingClientRect();
    return box.x + box.width / 2 - (divider.x + divider.width / 2);
  });
  expect(Math.abs(offset)).toBeLessThan(1);
  const lines = await hour.evaluate((el) => {
    const before = getComputedStyle(el, "::before");
    const after = getComputedStyle(el, "::after");
    return parseFloat(before.width) + parseFloat(after.width)
      + 2 * parseFloat(getComputedStyle(el).columnGap)
      + el.querySelector("span")!.getBoundingClientRect().width;
  });
  const divider = (await hour.boundingBox())!;
  expect(lines).toBeCloseTo(divider.width, 0);
  const between = await nextStory.evaluate((el) => {
    const line = getComputedStyle(el, "::before");
    return {
      style: line.borderTopStyle,
      x: el.getBoundingClientRect().left + parseFloat(line.left),
      width: parseFloat(line.width),
    };
  });
  expect(between.style).toBe("dashed");
  expect(between.x).toBeCloseTo(divider.x, 0);
  expect(between.width).toBeCloseTo(divider.width, 0);
  expect(divider.x).toBeCloseTo((await headline.boundingBox())!.x, 0);
  const time = expandable.locator(".timeline-time");
  if (isMobile) {
    const headerButtons = page.locator(".site-header-actions button:visible");
    await expect(headerButtons).toHaveCount(4);
    for (const button of await headerButtons.all()) {
      await expect(button).toHaveCSS("width", "36px");
      await expect(button).toHaveCSS("height", "36px");
    }
    await expect(page.locator(".news-topics")).toHaveCSS(
      "padding-bottom",
      "8px",
    );
    const clockBox = (await time.boundingBox())!;
    const titleBox = await headline.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const first = range.getClientRects()[0];
      return { x: first.x, y: el.getBoundingClientRect().y };
    });
    const dotGap = await time.evaluate((el) => {
      const dot = getComputedStyle(el, "::after");
      return -parseFloat(dot.left) - parseFloat(dot.width) / 2;
    });
    expect(dotGap).toBe(8);
    expect(titleBox.x - clockBox.x - clockBox.width).toBeCloseTo(dotGap, 0);
    await expect(page.locator(".timeline-month").first()).toHaveCSS(
      "border-width",
      "0px",
    );
    await expect(page.locator(".timeline-day h2 + .timeline-hour")).toHaveCount(
      0,
    );
    expect(Math.abs(titleBox.y - clockBox.y)).toBeLessThan(3);
    await headline.click();
    const details = expandable.locator(".news-details");
    await expect(details).toBeVisible();
    expect((await details.boundingBox())!.x).toBeCloseTo(clockBox.x, 0);
    await headline.click();
    await expect(hour).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    expect(
      await page
        .locator(".timeline-day h2")
        .first()
        .evaluate((el) => getComputedStyle(el, "::after").borderLeftWidth),
    ).toBe("1px");
  }
  const tick = await time.evaluate((el) => {
    const dot = getComputedStyle(el, "::after");
    const day = el.closest(".timeline-day")!;
    const rail = parseFloat(getComputedStyle(day, "::before").left);
    const start = el.getBoundingClientRect().x + parseFloat(dot.left);
    return {
      offset: start - (day.getBoundingClientRect().x + rail),
      dotSize: dot.width,
      dotRadius: dot.borderRadius,
      clearance: start - el.closest("article")!.getBoundingClientRect().x,
      dash: getComputedStyle(el, "::before").content,
    };
  });
  expect(tick.dash).toBe("none");
  expect(tick.dotSize).toBe("4px");
  expect(tick.dotRadius).toBe("50%");
  expect(tick.clearance).toBeGreaterThanOrEqual(2);
  expect(Math.abs(tick.offset)).toBeLessThan(1);
  const search = page.getByRole("searchbox", { name: "Претражи вести" });
  await expect(page.getByRole("button", { name: "Пратим", exact: true })).toHaveCount(0);
  const saved = page.getByRole("button", { name: "Сачувано", exact: true });
  const newest = page.getByRole("button", { name: "Најновије", exact: true });
  await expect(search).toHaveCSS("font-size", isMobile ? "16px" : "14px");
  for (const control of [search, saved]) {
    await expect(control).toHaveCSS("height", "36px");
  }
  if (phone) {
    await expect(saved).toHaveCSS("width", "36px");
  }
  await expect(newest).toHaveCSS("height", isMobile ? "30px" : "32px");
  if (isMobile) {
    await page.getByRole("button", { name: "Изабери датум" }).click();
  }
  const archive = page.locator(".page-index:visible");
  await expect(archive.locator("summary").first()).toHaveCSS("height", "36px");
  await expect(archive.locator("summary").first()).toHaveCSS(
    "font-size",
    isMobile ? "12px" : "14px",
  );
});

test("the second mobile headline line spans the full row", async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await page.goto("/vesti");
  const headline = page.locator(".timeline-event[id] .news-body h4").first();
  await expect(headline).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const lines = await headline.evaluate((title) => {
    title.textContent = "и ".repeat(100);
    const range = document.createRange();
    range.selectNodeContents(title);
    const body = title.closest(".news-body")!.getBoundingClientRect();
    const buttons = title.closest("article")!.querySelector(".news-buttons")!.getBoundingClientRect();
    const [first, second] = range.getClientRects();
    return {
      firstGap: buttons.left - first.right,
      indent: second.left - body.left,
      remaining: body.right - second.right,
    };
  });
  expect(lines.firstGap).toBeGreaterThanOrEqual(0);
  expect(lines.indent).toBe(0);
  expect(lines.remaining).toBeLessThan(20);
});

test("opening a story preserves the positions of headline lines and source pills", async ({ page }) => {
  await page.goto("/vesti");
  const headline = page.locator(".timeline-event[id] .news-body h4").first();
  await expect(headline).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const linePositions = () => headline.evaluate((title) => {
    const range = document.createRange();
    range.selectNodeContents(title);
    const origin = title.closest(".news-body")!.getBoundingClientRect().top;
    const clock = title.closest(".timeline-event")!.querySelector(".timeline-time")!;
    const box = clock.getBoundingClientRect();
    return {
      pills: Array.from(title.closest(".news-body")!.querySelectorAll(".news-sources a"), link => {
        const rect = link.getBoundingClientRect();
        return [rect.left, rect.top - origin, rect.width, rect.height];
      }),
      lines: Array.from(range.getClientRects(), rect => rect.top - origin),
      clockOffset: box.top - origin,
      clockHeight: box.height,
      titleHeight: parseFloat(getComputedStyle(title).lineHeight),
    };
  });
  const gaps = await headline.evaluate(title => {
    const body = title.closest(".news-body")!;
    const sources = body.querySelector(".news-sources")!.getBoundingClientRect();
    const actions = body.querySelector(".news-discussion")!.getBoundingClientRect();
    return {
      above: sources.top - title.getBoundingClientRect().bottom,
      below: actions.top - sources.bottom,
    };
  });
  expect(gaps.above).toBeGreaterThanOrEqual(8);
  expect(gaps.below).toBeGreaterThanOrEqual(4);
  const closed = await linePositions();
  expect(closed.pills.length).toBeGreaterThan(0);
  expect(closed.clockOffset).toBe(0);
  expect(closed.clockHeight).toBe(closed.titleHeight);
  await headline.click();
  await expect(page.locator(".news-details").first()).toBeVisible();
  expect(await linePositions()).toEqual(closed);
});

test("clicking outside collapses the story and keeps the next story interactive", async ({
  page,
  isMobile,
}) => {
  const activate = isMobile ? "tap" : "click";
  await page.goto("/vesti");
  const stories = page.locator(".timeline-event:has(summary)");
  const first = stories.nth(0);
  const second = stories.nth(1);

  await expect(first.locator(".news-comment-link")).toBeVisible();
  await first.locator("summary")[activate]();
  await expect(first.locator(".news-details")).toBeVisible();
  const headline = second.locator("summary");
  await headline.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  const before = (await headline.boundingBox())!.y;
  await headline[activate]();
  const details = second.locator(".news-details");
  await expect(details).toBeVisible();
  await expect(first.locator(".news-details")).toHaveCount(0);
  expect(Math.abs((await headline.boundingBox())!.y - before)).toBeLessThanOrEqual(1);
  await expect(second.locator(".news-sources a").first()).toBeVisible();
  await expect(first.locator(".news-sources a").first()).toBeVisible();
  await expect(second.locator(".news-buttons button")).toHaveCount(2);
  if (isMobile) await expect(details).toHaveCSS("animation-name", "none");

  await page.locator(".timeline-day h2").first()[activate]();
  await expect(details).toHaveCount(0);
  await second.locator(".news-comment-link")[activate]();
  await expect(page.getByRole("dialog", { name: "Коментар", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(details).toHaveCount(0);
});

test("a related link reopens its target even when the URL already points to it", async ({
  page,
  isMobile,
}) => {
  const all = stories(timelineSchema.parse(data));
  const month = all[0].date.slice(0, 7);
  const current = all.filter((story) => story.date.startsWith(month));
  const matches = relatedById(current);
  const source = current.find((story) => matches.get(story.id)?.[0]?.date === story.date)!;
  const solo = current.find((story) => !story.summary && !matches.has(story.id))!;
  await page.goto("/vesti#" + solo.id);
  const row = page.locator("#" + source.id);
  const activate = isMobile ? "tap" : "click";
  const single = page.locator("#" + solo.id);
  await expect(single.locator(".news-details")).toBeVisible();
  await single.locator("summary")[activate]();
  await expect(single.locator(".news-comment-link")).toBeVisible();
  await expect(single.locator("h4")).toBeVisible();
  await expect(single.locator("summary h4")).toBeVisible();
  await single.locator("summary")[activate]();
  await expect(single.locator(".news-detail-bar").getByRole("button", { name: /^Коментари/ })).toBeVisible();
  await single.locator("summary")[activate]();
  await expect(single.locator(".news-comment-link")).toBeVisible();
  const share = single.getByRole("button", { name: /^Подели/ });
  const save = single.getByRole("button", { name: /Сачувај вест/ });
  await expect(share).toBeVisible();
  await expect(save).toBeVisible();
  const shareBox = (await share.boundingBox())!;
  const saveBox = (await save.boundingBox())!;
  expect([shareBox.width, shareBox.height, saveBox.width, saveBox.height]).toEqual([28, 28, 28, 28]);
  expect(shareBox.x + shareBox.width).toBeCloseTo(saveBox.x, 0);
  await page.evaluate(() => Object.defineProperty(navigator, "share", {
    value: async ({ url }: ShareData) => { document.body.dataset.sharedUrl = url; },
  }));
  await share[activate]();
  expect(await page.locator("body").getAttribute("data-shared-url")).toBe(
    new URL("/vesti#" + solo.id, page.url()).href,
  );
  await expect(single.locator(".news-related")).toHaveCount(0);
  await page.goto("/vesti#" + source.id);
  await expect(row.locator(".news-details")).toBeVisible();
  await row.locator("summary")[activate]();
  await expect(row.locator("summary h4")).toBeVisible();
  await row.locator("summary h4")[activate]();
  const link = row.locator(".news-related a").first();
  await expect(link).toBeVisible();
  const hash = await link.evaluate((a: HTMLAnchorElement) => a.hash);
  const target = page.locator(hash);
  await link[activate]();
  await expect(target.locator(".news-details")).toBeVisible();
  await target.locator("summary")[activate]();
  await expect(target.locator(".news-details")).toHaveCount(0);
  await row.locator("summary")[activate]();
  await link[activate]();
  await expect(target.locator(".news-details")).toBeVisible({ timeout: 2000 });
});

test("news search, bookmarks, deep links and read history", async ({
  page,
  isMobile,
  context,
  baseURL,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: baseURL!,
  });
  await page.goto("/vesti");
  const search = page.getByRole("searchbox", { name: "Претражи вести" });
  for (const term of ["Барич", "Barič", "baric"]) {
    await search.fill(term);
    await expect(page.getByRole("article").first()).toBeVisible();
  }
  await search.fill("");
  const row = page.locator(".timeline-event:has(summary)").first();
  await row.getByRole("button", { name: /Сачувај вест/ }).click();
  await expect(page.getByText("Вест је сачувана.")).toBeVisible();
  await expect(row.getByRole("list", { name: "Извори" })).toBeVisible();
  await row.locator("summary").focus();
  await expect(row.locator("summary")).toHaveCSS("outline-style", "none");
  const timestamp = row.locator(".timeline-time");
  const markerColor = await timestamp.evaluate(
    (el) => getComputedStyle(el, "::after").backgroundColor,
  );
  await expect(timestamp).toHaveCSS("color", markerColor);
  await expect(row.locator("h4")).toHaveCSS("color", markerColor);
  const source = row.locator(".news-sources a").first();
  await expect(source).toHaveAttribute("target", "_blank");
  await expect(source).toHaveCSS("border-radius", "6px");
  expect(await source.evaluate(link => getComputedStyle(link, "::after").content)).toBe("none");
  await expect(source).toHaveCSS("min-height", isMobile ? "22px" : "20px");
  if (isMobile) {
    expect(await source.evaluate(link => getComputedStyle(link, "::before").height)).toBe("28px");
  }
  if (!isMobile) {
    const appearance = () => source.evaluate(link => {
      const style = getComputedStyle(link);
      return [style.backgroundColor, style.color, style.borderColor];
    });
    const before = await appearance();
    await source.hover();
    expect(await appearance()).toEqual(before);
  }
  await row.locator("summary").click();
  const details = row.locator(".news-details");
  await expect(details).not.toContainText("Аутоматски пренет");
  await expect(details.getByRole("button", { name: /^Коментари/ })).toBeVisible();
  await expect(source).toBeVisible();
  await expect(row.getByRole("button", { name: "Копирај везу" })).toHaveCount(0);
  await page.evaluate(() => Object.defineProperty(navigator, "share", { value: undefined }));
  await row.getByRole("button", { name: /^Подели/ }).click();
  await expect(row.getByRole("status")).toHaveText("Веза је копирана.");
  const url = await page.evaluate(() => navigator.clipboard.readText());
  await page.goto(url);
  await page.reload();
  await expect(row.locator("details")).toHaveAttribute("open", "");
  await expect(row).toHaveAttribute("data-read", "true");
  await page.getByRole("button", { name: "Сачувано", exact: true }).click();
  await expect(page.getByRole("article")).toHaveCount(1);
  await row.getByRole("button", { name: /Уклони из сачуваних/ }).click();
  await expect(page.getByRole("article")).toHaveCount(0);
});

test("hourly checks automatically display new stories", async ({ page }) => {
  let requests = 0;
  await page.clock.install({ time: new Date("2099-01-01T07:30:00Z") });
  await page.route("**/vesti/feed.json", (route) => {
    requests++;
    return route.fulfill({
      json: {
        ...data,
        "2099-01-01": [
          {
            headline: "Вест из новог месеца",
            reportedAt: "09:15",
            sources: [{ label: "Извор", url: "https://example.org/report" }],
          },
        ],
      },
    });
  });
  await page.goto("/vesti");
  await expect(page.locator(".news-controls")).toBeVisible();
  const first = page.locator("article").first();
  await page.clock.fastForward(30 * 60000);
  expect(requests).toBe(0);
  await page.clock.fastForward(31 * 60000);
  await expect(page.locator(".news-update")).toHaveCount(0);
  await expect(first.locator("h4")).toHaveText("Вест из новог месеца");
  await expect(page.locator(".timeline-month > h2")).toHaveCount(0);
  await expect(page.locator(".timeline-day h2 time")).toHaveText(
    "Четвртак, 1. јануар 2099.",
  );
  await expect(page.locator(".timeline-hour")).toHaveCount(0);
  await expect(page.locator(".timeline-page .heading-description")).toHaveCount(
    0,
  );
  const live = page.locator(
    "#hronologija .timeline-day h2 > .news-live:first-child",
  );
  await expect(live).toHaveText("Уживо");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  expect(
    await live.evaluate((el) => {
      const dot = getComputedStyle(el.parentElement!, "::before");
      const pulse = getComputedStyle(el, "::after");
      return (
        dot.backgroundColor === getComputedStyle(el).color &&
        dot.left === pulse.left &&
        dot.top === pulse.top &&
        pulse.animationName === "news-pulse"
      );
    }),
  ).toBe(true);
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(
    await live.evaluate((el) => getComputedStyle(el, "::after").animationName),
  ).toBe("none");
  await expect(page.getByText("Ново од последње посете")).toHaveCount(0);
  expect(requests).toBe(1);
});

test("five minute status checks apply changed editions automatically", async ({
  page,
}) => {
  const now = Date.parse("2026-12-15T10:00Z");
  await page.clock.install({ time: new Date(now) });
  let changed = 0;
  let requests = 0;
  await page.route("**/vesti/status.json", (route) => {
    expect(route.request().headers()["x-vesti-reader"]).toBeUndefined();
    return route.fulfill({
      json: {
        completed: now,
        changed,
        health: { checked: now, editor: "partial", unavailable: 1 },
      },
    });
  });
  await page.route("**/vesti/feed.json", (route) => {
    requests++;
    return route.fulfill({
      json: {
        ...data,
        "2099-01-01": [
          {
            headline: "Нова објава",
            reportedAt: "09:15",
            sources: [{ label: "Извор", url: "https://example.org/report" }],
          },
        ],
      },
    });
  });
  const status = page.waitForResponse("**/vesti/status.json");
  await page.goto("/vesti");
  await status;
  await expect(page.locator(".news-head")).toHaveCount(0);
  const first = page.locator("article").first().locator("h4");
  changed = now + 15000;
  await page.clock.fastForward(4 * 60000);
  expect(requests).toBe(0);
  await page.clock.fastForward(60000);
  await expect(page.locator(".news-update")).toHaveCount(0);
  await expect(first).toHaveText("Нова објава");
  expect(requests).toBe(1);
});

test("live updates avoid polling, preserve position and recover after a dropped socket", async ({
  page,
  baseURL,
}) => {
  const now = Date.parse("2026-12-15T10:00Z");
  await page.clock.install({ time: new Date(now) });
  // Serve the built site under its production origin without reaching production.
  await page.route("https://pravonadlanu.com/**", async (route) => {
    const url = new URL(route.request().url());
    const response = await route.fetch({
      url: baseURL + url.pathname + url.search,
    });
    await route.fulfill({ response });
  });
  let polls = 0,
    feeds = 0;
  await page.route("**/vesti/status.json", (route) => {
    polls++;
    return route.fulfill({ json: { completed: now + 60000 } });
  });
  await page.route("**/vesti/feed.json", (route) => {
    feeds++;
    return route.fulfill({ json: data });
  });
  const sockets: import("@playwright/test").WebSocketRoute[] = [];
  await page.routeWebSocket(
    "wss://pnd-vesti-editor.almostlogical-stefan.workers.dev/live",
    (ws) => {
      sockets.push(ws);
      ws.send(JSON.stringify({ type: "status", completed: now, changed: 0 }));
    },
  );
  await page.goto("https://pravonadlanu.com/vesti");
  await expect.poll(() => sockets.length).toBe(1);
  const first = page.locator("article").first().locator("h4");
  await page.clock.fastForward(5 * 60000);
  expect(polls).toBe(0);
  const day = Object.keys(data).sort().at(-1)! as keyof typeof data;
  const anchor = page.locator("article").nth(12);
  await anchor.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.clock.runFor(100);
  const id = await anchor.getAttribute("id");
  const target = page.locator("#" + id);
  const top = await target.evaluate((el) => el.getBoundingClientRect().top);
  sockets[0].send(
    JSON.stringify({
      type: "status",
      changed: now + 1,
      base: 0,
      patch: {
        days: {
          [day]: [
            {
              sources: data[day][0].sources,
              reportedAt: "23:59",
              headline: "Пробна вест на врху",
            },
            ...data[day],
          ],
        },
        removed: [],
      },
    }),
  );
  await expect(first).toHaveText("Пробна вест на врху");
  await expect
    .poll(async () =>
      Math.abs(
        (await target.evaluate((el) => el.getBoundingClientRect().top)) - top,
      ),
    )
    .toBeLessThan(2);
  await page.evaluate(() => window.scrollTo(0, 0));
  sockets[0].send(
    JSON.stringify({
      type: "status",
      changed: now + 2,
      base: now + 1,
      patch: {
        days: {
          "2099-01-01": [
            {
              headline: "Директна објава",
              reportedAt: "11:01",
              sources: [{ label: "Извор", url: "https://example.org/report" }],
            },
          ],
        },
        removed: [],
      },
    }),
  );
  await expect(page.locator(".news-update")).toHaveCount(0);
  await expect(first).toHaveText("Директна објава");
  expect(feeds).toBe(0);
  await sockets[0].close();
  await expect.poll(() => polls).toBe(1);
  await page.clock.fastForward(25000);
  await expect.poll(() => sockets.length).toBe(2);
  await page.clock.fastForward(5 * 60000);
  expect(polls).toBe(1);
  await page.clock.fastForward(4 * 60000);
  await expect.poll(() => polls).toBe(2);
});

test("landing readers automatically receive the newest confirmed edition", async ({
  page,
  baseURL,
}) => {
  const now = Date.parse("2026-12-15T10:00Z");
  await page.clock.install({ time: new Date(now) });
  await page.route("https://pravonadlanu.com/**", async (route) => {
    const url = new URL(route.request().url());
    const response = await route.fetch({
      url: baseURL + url.pathname + url.search,
    });
    await route.fulfill({ response });
  });
  let reads = 0;
  await page.route("**/vesti/feed.json", (route) => {
    reads++;
    expect(route.request().headers()["x-vesti-min-edition"]).toBe(String(now));
    return route.fulfill({
      headers: { "X-Vesti-Edition": String(reads === 1 ? now - 1 : now) },
      json: {
        ...data,
        "2099-02-01": [
          {
            headline: reads === 1 ? "Застарела објава" : "Нова објава",
            reportedAt: "09:15",
            sources: [{ label: "Извор", url: "https://example.org/report" }],
          },
        ],
      },
    });
  });
  await page.routeWebSocket(
    "wss://pnd-vesti-editor.almostlogical-stefan.workers.dev/live",
    (ws) =>
      ws.send(JSON.stringify({ type: "status", completed: now, changed: now })),
  );
  await page.goto("https://pravonadlanu.com/vesti");
  await expect.poll(() => reads).toBe(1);
  const offer = page.getByRole("button", { name: "1 нова вест" });
  await expect(offer).toHaveCount(0);
  await page.clock.fastForward(60000);
  await expect(offer).toHaveCount(0);
  await expect(page.locator("article h4").first()).toHaveText("Нова објава");
  expect(reads).toBe(2);
});

test("overnight tabs pause fallback requests and resume at 08:00 Serbian time", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-12-15T22:58Z") });
  let statuses = 0,
    feeds = 0;
  await page.route("**/vesti/status.json", (route) => {
    statuses++;
    return route.fulfill({ json: { completed: null } });
  });
  await page.route("**/vesti/feed.json", (route) => {
    feeds++;
    return route.fulfill({ json: data });
  });
  await page.goto("/vesti");
  await expect.poll(() => statuses).toBe(1);
  await page.clock.fastForward(3 * 60000);
  await page.clock.fastForward(3 * 60000);
  await expect.poll(() => statuses).toBe(2);
  await page.clock.fastForward(474 * 60000);
  await expect(page.locator(".news-controls")).toBeVisible();
  expect([statuses, feeds]).toEqual([2, 0]);
  await page.clock.fastForward(3 * 60000);
  await expect.poll(() => statuses).toBe(3);
  await expect.poll(() => feeds).toBe(1);
});

test("overnight search still loads the archive on demand", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-07-15T23:00Z") });
  let statuses = 0,
    feeds = 0;
  await page.route("**/vesti/status.json", (route) => {
    statuses++;
    return route.fulfill({ json: { completed: null } });
  });
  await page.route("**/vesti/feed.json", (route) => {
    feeds++;
    return route.fulfill({ json: data });
  });
  await page.goto("/vesti");
  await page.getByRole("searchbox", { name: "Претражи вести" }).fill("Барич");
  await expect(page.locator(".news-results")).toContainText("у архиви");
  await expect.poll(() => feeds).toBe(1);
  await page.clock.fastForward(61 * 60000);
  expect([statuses, feeds]).toEqual([0, 1]);
});

test("daily orders use all discussions, keeping editor pins above results", async ({
  page,
}) => {
  const feed = stories(timelineSchema.parse(data));
  const day = feed[0].date;
  await page.clock.setFixedTime(new Date(day + "T19:00:00Z"));
  await page.route("**/api/news-pins", (route) =>
    route.fulfill({
      json: { day, ids: [feed[4].id] },
      headers: { "Access-Control-Allow-Origin": "*" },
    }),
  );
  await page.route("**/admin/news-pins", (route) =>
    route.fulfill({ status: 403 }),
  );
  await page.route("**/discussion", (route) => {
    const { stories: ids } = route.request().postDataJSON();
    const json = Object.fromEntries(
      ids.map((id: string) => [
        id,
        {
          total: id === feed[6].id ? 12 : id === feed[7].id ? 9 : 0,
          counts: {
            support: id === feed[5].id ? 13 : id === feed[7].id ? 8 : 0,
          },
          mine: null,
        },
      ]),
    );
    return route.fulfill({
      json,
      headers: { "Access-Control-Allow-Origin": "*" },
    });
  });
  await page.goto("/vesti");
  await expect(
    page.getByRole("group", { name: "Редослед вести" }).getByRole("button"),
  ).toHaveCount(2);
  const rows = page.locator(".timeline-event");
  await expect(rows.first()).toHaveAttribute("data-pinned", "true");
  await expect(rows.first()).toHaveId(feed[4].id);
  await expect(page.getByRole("button", { name: /^Закачи ·/ })).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const layout = () =>
    page.evaluate(() => {
      const rect = (selector: string) => {
        const { x, y, width } = document
          .querySelector(selector)!
          .getBoundingClientRect();
        return { x, y, width };
      };
      return [
        rect(".news-topics"),
        rect(innerWidth > 900 ? ".page-index-sidebar" : ".timeline-date-bar"),
        rect("#hronologija"),
        rect(".timeline-event"),
        rect(".timeline-month + .timeline-month .timeline-event"),
      ];
    });
  const initialLayout = await layout();
  for (const [name, i] of [
    ["Најпопуларније", 7],
    ["Најновије", 0],
  ] as const) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect(rows.nth(1)).toHaveId(feed[i].id);
    expect(await layout()).toEqual(initialLayout);
    await expect(page.locator("#" + feed[4].id)).toHaveCount(1);
  }

  await page.getByRole("button", { name: "Најпопуларније" }).click();
  if (page.viewportSize()!.width <= 900)
    await page.getByRole("button", { name: "Изабери датум" }).click();
  const date = page.locator('.page-index:visible a[href^="#dan-"]').first();
  const href = await date.getAttribute("href");
  await date.click();
  await expect(
    page.getByRole("button", { name: "Најновије", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(href!)).toBeInViewport();

  const next = new Date(day + "T12:00:00Z");
  next.setUTCDate(next.getUTCDate() + 1);
  await page.clock.setFixedTime(next);
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await expect(page.locator("[data-pinned]")).toHaveCount(0);
  await expect(rows.first()).toHaveId(feed[0].id);
});
