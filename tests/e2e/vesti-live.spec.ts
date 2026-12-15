import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { renderPage } from "../../src/lib/vesti-edge";
import { timelineView } from "../../src/lib/timeline-view";
import { timelineSchema } from "../../src/lib/timeline-model";
import timeline from "../../content/political-timeline.json" with { type: "json" };

test("a new month replaces the exported reports and date picker after hydration", async ({
  page,
  isMobile,
}) => {
  const data = timelineSchema.parse({
    ...timeline,
    "2099-02-05": [
      {
        headline: "Провера новог месеца",
        sources: [{ label: "Извор", url: "https://example.org/" }],
      },
    ],
  });
  const shell = await readFile("out/vesti.html", "utf8");
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.route("**/vesti", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: renderPage(shell, timelineView(data, "")!),
    }),
  );
  await page.goto("/vesti");
  if (isMobile)
    await page.getByRole("button", { name: "Изабери датум" }).click();
  const index = isMobile
    ? page.getByRole("dialog")
    : page.locator(".page-index-sidebar");
  await index.locator('a[href="#dan-2099-02-05"]').click();
  await expect(page).toHaveURL(/#dan-2099-02-05$/);
  await expect(page.locator(".timeline-event h4")).toHaveText(
    "Провера новог месеца",
  );
  expect(errors).toEqual([]);
});
