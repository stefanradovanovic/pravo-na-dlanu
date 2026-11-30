import { expect, test } from "@playwright/test";
import timeline from "../../content/political-timeline.json" with { type: "json" };

test("the date index opens the election-night reports and their sources", async ({
  page,
  isMobile,
}) => {
  await page.goto("/hronologija");
  let index = page.locator(".page-index-sidebar");
  if (isMobile) {
    await page.getByRole("button", { name: "Изабери датум" }).click();
    index = page.getByRole("dialog");
  }
  await index.getByRole("link", { name: "Октобар 2026." }).click();
  await expect(page).toHaveURL(/\/hronologija\/2026-10$/);
  if (isMobile)
    await page.getByRole("button", { name: "Изабери датум" }).click();
  const day = "#dan-2026-10-25";
  await index.locator(`a[href="${day}"]`).click();
  await expect(page).toHaveURL(/#dan-2026-10-25$/);
  if (isMobile) await expect(page.getByRole("dialog")).toBeHidden();
  else
    await expect(index.locator('a[aria-current="location"]')).toHaveAttribute(
      "href",
      day,
    );

  const reports = page.locator(day).getByRole("article");
  await expect(reports.locator("time")).toHaveText([
    "07:00",
    "21:33",
    "22:15",
    "23:02",
  ]);
  const celebration = reports.filter({ hasText: "Грађани изашли на улице" });
  const sources = celebration
    .getByRole("list", { name: "Извори" })
    .getByRole("link");
  await expect(sources).toHaveCount(2);
  const sourceUrl = await sources
    .first()
    .evaluate((link: HTMLAnchorElement) => link.href);
  await page
    .context()
    .route(sourceUrl, (route) => route.fulfill({ body: "Извор" }));
  const [sourceTab] = await Promise.all([
    page.waitForEvent("popup"),
    sources.first().click(),
  ]);
  await expect(sourceTab).toHaveURL(sourceUrl);
  await expect(page).toHaveURL(/#dan-2026-10-25$/);
  await sourceTab.close();
  await page.reload();
  await expect(celebration).toBeInViewport();
});

test("the landing page sends a single month and old date links open its archive", async ({
  page,
}) => {
  const latest = Object.keys(timeline).sort().at(-1)!.slice(0, 7);
  const olderDate = Object.keys(timeline).sort()[0] as keyof typeof timeline;
  const archivePath = "/hronologija/" + olderDate.slice(0, 7);
  const html = await (await page.request.get("/hronologija")).text();
  expect(html).not.toContain(timeline[olderDate][0].headline);
  await page.goto("/hronologija");
  await expect(page.locator(".timeline-month")).toHaveCount(1);
  await expect(page.locator(".timeline-month")).toHaveAttribute(
    "id",
    "mesec-" + latest,
  );
  await page.goto("/hronologija#dan-" + olderDate);
  await expect(page).toHaveURL(
    new RegExp(archivePath + "#dan-" + olderDate + "$"),
  );
  await expect(page.locator("#dan-" + olderDate + " h3")).toBeInViewport();
  await page.getByRole("link", { name: "Цела хронологија за штампу" }).click();
  await expect(page.locator(".timeline-event")).toHaveCount(
    Object.values(timeline).flat().length,
  );
});

test("the full archive keeps its date navigation on screen and hides it in print", async ({
  page,
  isMobile,
}) => {
  await page.goto("/hronologija/stampa");
  const sidebar = page.getByRole("navigation", { name: "Архива по датумима" });
  const trigger = page.getByRole("button", { name: "Изабери датум" });
  if (isMobile) await trigger.click();
  const index = isMobile ? page.getByRole("dialog") : sidebar;
  await index.locator("summary").filter({ hasText: "Октобар 2026." }).click();
  await index.locator('a[href="#dan-2026-10-25"]').click();
  await expect(page).toHaveURL(/\/hronologija\/stampa#dan-2026-10-25$/);
  await expect(page.locator("#dan-2026-10-25 h3")).toBeInViewport();
  if (isMobile) await expect(index).toBeHidden();
  await page.emulateMedia({ media: "print" });
  await expect(sidebar).toBeHidden();
  await expect(trigger).toBeHidden();
  await expect(page.locator(".timeline-event")).toHaveCount(
    Object.values(timeline).flat().length,
  );
});
