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
  await expect(notice).toContainText(
    "За термине будућих гласања пратите профил:",
  );
  const profile = "https://www.instagram.com/iamklara_/";
  const link = notice.getByRole("link", { name: profile });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", profile);
  const description = notice.locator(".ui-dialog-description");
  for (const property of [
    "font-size",
    "font-family",
    "font-weight",
    "line-height",
  ]) {
    const expected = await description.evaluate(
      (element, name) => getComputedStyle(element).getPropertyValue(name),
      property,
    );
    await expect(link).toHaveCSS(property, expected);
  }
  await notice.getByRole("button", { name: "Затвори" }).click();
  await expect(notice).toBeHidden();
  const warning = page.getByText("Гласање је привремено обустављено.", {
    exact: true,
  });
  await expect(warning).toBeVisible();
  await expect(warning).toHaveCSS("text-align", "center");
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
