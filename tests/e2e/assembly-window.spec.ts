import votingHours from "../../src/lib/initial-assembly-hours.json" with { type: "json" };
const openAt = Date.UTC(2026, 11, 10, votingHours.open - 1);
const schedule = {
  on: Date.UTC(2026, 11, 9, 23),
  start: votingHours.open * 60,
  end: votingHours.close * 60,
  paused: false,
};
test.beforeEach(async ({ page }) => {
  await page.route("**/api/assembly-time", async (route) => {
    const now = await page.evaluate(() => Date.now());
    await route.fulfill({ json: { now, schedule } });
  });
});
const outside = new Date(openAt - 3_600_000);
import { expect, test } from "@playwright/test";
import { assemblyVotingPaused } from "../../convex/ratingContract";
import { assemblyVotingWeek } from "../../src/lib/assembly-voting-week";
import saved from "../../content/assembly-ranking-archive.json" with { type: "json" };
import directory from "../../content/assembly-directory.json" with { type: "json" };

test.skip(assemblyVotingPaused, "Voting is paused");
const instant = openAt + 600000;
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
  await expect(page.getByText(/Последње ажурирање/)).toBeVisible();
  await expect(page.getByText(/Резултати се објављују/)).toContainText(
    `Гласање је отворено до ${votingHours.close}:00.`,
  );
  await expect(
    page.getByRole("row").filter({ hasText: deputy.name }),
  ).toContainText("87");
  expect(requests).toHaveLength(1);
});

test("voting confirmations show the updated allowance and can be dismissed", async ({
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
  let voteRemaining = 10;
  let warningRemaining = 5;
  await page.route("**/assembly-ratings", (route) => {
    const request = route.request();
    const headers = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Methods": "OPTIONS,POST",
    };
    if (request.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    const { operation, score } = request.postDataJSON();
    operations.push(operation);
    if (operation === "write") {
      if (score === "warning") warningRemaining--;
      else voteRemaining--;
    }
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
          vote: voteRemaining,
          warning: warningRemaining,
          full: false,
          resetsAt: instant + 18000000,
        },
      },
    });
  });
  await page.goto("/institucije/skupstina#mapa-poslanika");
  await expect(
    page.getByRole("dialog", { name: "Време гласања" }),
  ).toBeHidden();
  await page.getByRole("radio", { name: "Бодирога Дејан" }).press("Enter");
  const vote = page.getByRole("button", { name: "Оцени рад", exact: true });
  await vote.click();
  await expect(page.getByText(/Оцене 10\/10/)).toBeVisible();
  await page.keyboard.press("Escape");
  await vote.click();
  await page.getByRole("button", { name: "8", exact: true }).click();
  const confirmation = page.locator('[data-rating-feedback="saved"]');
  await expect(confirmation).toHaveText(
    /^Глас је забележен\s*Бодирога Дејан\s*Преостало данас Оцене 9 од 10 Опомене 5 од 5\s*У реду$/,
  );
  await confirmation.getByRole("button", { name: "У реду" }).click({
    timeout: 5_000,
  });
  await expect(confirmation).toBeHidden();
  expect(operations).toEqual(["read", "write"]);

  await page.getByRole("button", { name: "Изреци опомену" }).click();
  await page.getByRole("button", { name: "Потврди опомену" }).click();
  await expect(confirmation).toHaveText(
    /^Опомена је забележена\s*Бодирога Дејан \(−1 поен\)\s*Преостало данас Оцене 9 од 10 Опомене 4 од 5\s*У реду$/,
  );
  await expect(confirmation).toHaveAccessibleDescription(
    "Бодирога Дејан (−1 поен)",
  );
});

test("saved standings survive an unavailable public endpoint only in their own week", async ({
  page,
}) => {
  await page.route("**/api/assembly-results?*", (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.clock.setFixedTime(new Date(saved.archivedAt));
  await page.goto("/institucije/skupstina/rang-lista");
  await expect(
    page.getByText("Приказани су последњи доступни резултати."),
  ).toHaveCount(0);
  await expect(page.getByText(/Последње ажурирање/)).toBeVisible();
  await expect(
    page.getByRole("row").filter({ hasText: saved.totals[0].memberName }),
  ).toContainText(String(saved.totals[0].sum));
  await page.clock.setFixedTime(
    new Date(assemblyVotingWeek(saved.archivedAt).endsAt),
  );
  await page.reload();
  await expect(
    page.getByText(/Резултати тренутно нису доступни/),
  ).toBeVisible();
  await expect(page.getByRole("row")).toHaveCount(0);
});

test("voting notice links to Instagram and stays dismissed in the chamber", async ({
  page,
}) => {
  await page.clock.setFixedTime(outside);
  await page.goto("/institucije/skupstina#mapa-poslanika");
  const notice = page.getByRole("dialog", { name: "Време гласања" });
  await expect(notice).toContainText(
    `Данас можете гласати од ${votingHours.open}:00 до ${votingHours.close}:00.`,
  );
  await expect(
    notice.getByRole("link", { name: "https://www.instagram.com/iamklara_/" }),
  ).toHaveAttribute("href", "https://www.instagram.com/iamklara_/");
  await notice.getByRole("button", { name: "Затвори" }).click();
  await page.getByRole("radio", { name: "Бодирога Дејан" }).press("Enter");
  await expect(
    page.getByRole("button", { name: "Ранг-листа", exact: true }),
  ).toBeVisible();
  await expect(notice).toBeHidden();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Скупштина у 3Д" }).click();
  await expect(
    page
      .getByRole("dialog", { name: "Поглед са седишта" })
      .getByText(
        `Данас можете гласати од ${votingHours.open}:00 до ${votingHours.close}:00.`,
      ),
  ).toBeAttached();
});

test("Cloudflare time switches the notice and MP controls together without reloading", async ({
  page,
}) => {
  // The device is three hours slow throughout the voting window.
  await page.clock.install({ time: new Date(openAt - 3 * 3600000 - 120000) });
  await page.route("**/api/assembly-time", async (route) => {
    const now = await page.evaluate(() => Date.now());
    await route.fulfill({ json: { schedule, now: now + 3 * 3600000 } });
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/institucije/skupstina#mapa-poslanika");
  const notice = page.getByRole("dialog", { name: "Време гласања" });
  await expect(notice).toBeVisible();
  await page.clock.fastForward(121000);
  await expect(notice).toBeHidden();
  await page.getByRole("radio", { name: "Бодирога Дејан" }).press("Enter");
  const vote = page.getByRole("button", { name: "Оцени рад", exact: true });
  const warning = page.getByRole("button", { name: "Изреци опомену" });
  const ticker = page
    .locator(".assembly-seat-view .sr-only")
    .filter({ hasText: /Дана|Гласање је отворено/ });
  await expect(vote).toBeInViewport();
  await expect(warning).toBeInViewport();
  await vote.click({ trial: true });
  await warning.click({ trial: true });
  const hours = page
    .getByRole("dialog", { name: "Поглед са седишта" })
    .getByRole("region", { name: "Бодирога Дејан" })
    .getByText(/Гласање је отворено од/);
  await expect(hours).toHaveCount(0);
  await expect(ticker).toContainText("Гласање је отворено");
  await page.clock.fastForward(
    (votingHours.close - votingHours.open) * 3600000,
  );
  await expect(notice).toBeVisible();
  await notice.getByRole("button", { name: "Затвори" }).click();
  await expect(vote).toHaveCount(0);
  await expect(warning).toHaveCount(0);
  await expect(hours).toHaveCount(0);
  await expect(ticker).toBeAttached();
  await page.clock.fastForward(
    (24 - votingHours.close + votingHours.open) * 3600000,
  );
  await expect(vote).toHaveCount(0);
  await expect(warning).toHaveCount(0);
  await expect(notice).toContainText("Данас нема заказаног гласања.");
});
