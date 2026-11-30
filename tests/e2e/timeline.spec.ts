import { expect, test } from "@playwright/test";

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
  await index.locator("summary").filter({ hasText: "Октобар 2026." }).click();
  if (!isMobile) await expect(page).toHaveURL(/#mesec-2026-10$/);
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
  const sources = celebration.getByRole("list", { name: "Извори" }).getByRole("link");
  await expect(sources).toHaveCount(2);
  const sourceUrl = await sources.first().evaluate((link: HTMLAnchorElement) => link.href);
  await page.context().route(sourceUrl, (route) => route.fulfill({ body: "Извор" }));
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
