import { expect, test } from "@playwright/test";
import directory from "../../content/assembly-directory.json" with { type: "json" };
import { assemblyVotingWeek } from "../../src/lib/assembly-voting-week";

test("published results reach an open view without reloading", async ({
  page,
}) => {
  const now = Date.parse("2026-12-10T17:10:00Z");
  const weekStart = assemblyVotingWeek(now).startsAt;
  const member = directory.members[0];
  const schedule = {
    on: Date.parse("2026-12-09T23:00:00Z"),
    start: 1080,
    end: 1200,
    paused: false,
    revision: 1,
    next: null,
  };
  await page.clock.setFixedTime(now);
  let push!: (publishedAt: number) => void;
  await page.routeWebSocket("**/api/assembly-live", (socket) => {
    push = (publishedAt) =>
      socket.send(
        JSON.stringify({
          now: publishedAt,
          schedule: { ...schedule, publishedAt },
        }),
      );
    push(now);
  });
  await page.route("**/api/assembly-time", (route) =>
    route.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      json: { now, schedule },
    }),
  );
  let sum = 7;
  let reads = 0;
  await page.route("**/api/assembly-results?*", (route) => {
    reads++;
    return route.fulfill({
      json: {
        term: directory.term,
        weekStart,
        firstWeek: weekStart,
        updatedAt: now + (sum === 19 ? 1 : 0),
        intervalMinutes: 10,
        nextAt: null,
        scheduleRevision: 1,
        archived: false,
        profiles: [],
        totals: [
          {
            memberId: member.id,
            memberName: member.name,
            count: 1,
            sum,
            warnings: 0,
          },
        ],
      },
    });
  });
  const model = process.env.ASSEMBLY_MODEL_FIXTURE === "1";
  await page.goto(model ? "/skupstina" : "/institucije/skupstina/rang-lista");
  if (model) {
    await page.addLocatorHandler(
      page.getByRole("button", { name: /^Затвори (резултате|обавештење)$/ }),
      () => page.keyboard.press("Escape"),
    );
    await page.getByRole("button", { name: "Табела", exact: true }).click();
  }
  const row = page.getByRole("row").filter({ hasText: member.name }).first();
  await expect(row.getByRole("cell").nth(1)).toHaveText("7");
  await expect.poll(() => typeof push).toBe("function");
  const before = reads;
  sum = 19;
  push(now + 1);
  await expect(row.getByRole("cell").nth(1)).toHaveText("19");
  expect(reads).toBe(before + 1);
});
