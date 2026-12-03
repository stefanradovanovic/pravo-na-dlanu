import { expect, test } from "@playwright/test";
import { assemblyVotingPaused } from "../../convex/ratingContract";
import { assemblyVotingWeek } from "../../src/lib/assembly-voting-week";
import directory from "../../content/assembly-directory.json" with { type: "json" };

test.skip(assemblyVotingPaused, "Voting is paused");
const instant = Date.parse("2026-12-10T17:10:00Z");
const weekStart = assemblyVotingWeek(instant).startsAt;
const deputy = directory.members[0];

test("public rankings use the shared snapshot and display the local schedule", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(instant));
  const requests: string[] = [];
  await page.route("**/api/assembly-results?*", (route) => {
    requests.push(route.request().url());
    return route.fulfill({
      json: {
        term: directory.term,
        weekStart,
        updatedAt: instant,
        intervalMinutes: 10,
        firstWeek: weekStart,
        archived: false,
        profiles: [],
        totals: [
          {
            memberId: deputy.id,
            memberName: deputy.name,
            count: 12,
            sum: 87,
            warnings: 2,
          },
        ],
      },
    });
  });
  await page.goto("/institucije/skupstina/rang-lista");
  await expect(page.getByText(/Последње ажурирање/)).toContainText(
    "Гласање је отворено од 18:00 до 21:00.",
  );
  await expect(
    page.getByRole("row").filter({ hasText: deputy.name }),
  ).toContainText("87");
  expect(requests).toHaveLength(1);
});

test("a configured voting dialog reuses its read and shows the allowance returned by a save", async ({
  page,
}) => {
  test.skip(
    !process.env.ASSEMBLY_DIALOG_FIXTURE,
    "Requires a build with voting configured",
  );
  await page.clock.setFixedTime(new Date(instant));
  await page.addInitScript(() =>
    localStorage.setItem("assembly-rating-guest", crypto.randomUUID()),
  );
  const operations: string[] = [];
  await page.route("**/assembly-ratings", (route) => {
    const request = route.request();
    const headers = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Methods": "OPTIONS,POST",
    };
    if (request.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    const { operation } = request.postDataJSON();
    operations.push(operation);
    return route.fulfill({
      headers,
      json: {
        status: "ok",
        rating: {
          registered: true,
          score: null,
          nextVoteAt: null,
          nextWarningAt: null,
        },
        allowance: {
          vote: operation === "read" ? 10 : 9,
          warning: 5,
          full: false,
          resetsAt: instant + 18000000,
        },
      },
    });
  });
  await page.goto("/institucije/skupstina#mapa-poslanika");
  await page.getByRole("radio", { name: "Бодирога Дејан" }).press("Enter");
  const vote = page.getByRole("button", { name: "Оцени рад", exact: true });
  await vote.click();
  await expect(page.getByText(/Оцене 10\/10/)).toBeVisible();
  await page.keyboard.press("Escape");
  await vote.click();
  await page.getByRole("button", { name: "8", exact: true }).click();
  await expect(page.getByText(/Оцене 9\/10/)).toBeVisible();
  expect(operations).toEqual(["read", "write"]);
});
