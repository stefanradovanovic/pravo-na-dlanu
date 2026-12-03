import { expect, test } from "@playwright/test";
import { assemblyVotingPaused } from "../../convex/ratingContract";
import archive from "../../content/assembly-ranking-archive.json" with { type: "json" };

test("paused voting keeps the archived ranking without a reset or live connection", async ({
  page,
  hasTouch,
}) => {
  test.skip(!assemblyVotingPaused);
  const sockets: string[] = [];
  page.on("websocket", (socket) => sockets.push(socket.url()));
  await page.goto("/");
  await page.locator("[data-assembly-chamber-entry]").first().click();
  const notice = page.getByRole("dialog", {
    name: "Гласање је привремено обустављено",
  });
  await expect(notice).toContainText("Посетите нас ускоро");
  await notice.getByRole("button", { name: "Затвори" }).click();
  await expect(notice).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Претрага", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("timer")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /Оцени рад|Изреци опомену/ }),
  ).toHaveCount(0);
  const ranking = page
    .getByRole("dialog", { name: "Поглед са седишта" })
    .getByRole("button", { name: "Ранг-листа" });
  if (hasTouch) await ranking.tap();
  else await ranking.click();
  await expect(page.getByText(/Архива гласања/)).toBeVisible();
  await page.goto("/institucije/skupstina/rang-lista");
  await expect(page.locator("tbody tr")).toHaveCount(archive.totals.length);
  expect(sockets.filter((url) => url.includes(".convex.cloud"))).toEqual([]);
});
