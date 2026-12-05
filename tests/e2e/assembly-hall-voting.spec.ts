import { expect, test } from "@playwright/test";
import directory from "../../content/assembly-directory.json" with { type: "json" };
import type { HallPoll } from "../../convex/hallPollContract";
import { assemblyVotingWeek } from "../../src/lib/assembly-voting-week";
import { dismissVotingNotice } from "./voting-notice";

test.skip(
  process.env.HALL_POLL_FIXTURE !== "1",
  "Requires a build configured for the local Convex fixture at port 3211",
);
test.use({ launchOptions: { args: ["--enable-unsafe-swiftshader"] } });

test("each room ranks its own votes and the Assembly advertises the open hall poll after closing", async ({
  page,
}, testInfo) => {
  const assembly = "/institucije/skupstina";
  const now = Date.UTC(2026, 11, 10, 21);
  const weekStart = assemblyVotingWeek(now).startsAt;
  const deputy = directory.members[0];
  const assemblyResult = {
    memberId: deputy.id,
    memberName: deputy.name,
    count: 12,
    sum: 87,
    warnings: 2,
  };
  const poll: HallPoll = {
    id: "fixture-poll",
    revision: 1,
    question: "Ко ће бити премијер Републике Србије?",
    ticker: "Избор премијера",
    status: "open",
    options: [
      { id: "1", label: deputy.name, deputyId: deputy.id, votes: 2 },
      { id: "2", label: "Бојан", votes: 5 },
      { id: "3", label: "Вера", votes: 5 },
      { id: "4", label: "Горан", votes: 0 },
    ],
    resultsVersion: 1,
    winnerIds: [],
    refreshMinutes: 15,
    refreshedAt: now,
    nextRefreshAt: now + 900_000,
  };
  let publish: (value: HallPoll, querySet?: number) => void;
  await page.clock.setFixedTime(now);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await dismissVotingNotice({ page });
  await page.routeWebSocket("**/api/assembly-live", () => {});
  await page.routeWebSocket("ws://127.0.0.1:3211/api/*/sync", (socket) => {
    let version = { querySet: 0, ts: "AAAAAAAAAAA=", identity: 0 };
    let timestamp = 0;
    socket.onMessage((message) => {
      const request = JSON.parse(message.toString());
      if (request.type !== "ModifyQuerySet") return;
      const query = request.modifications.find(
        (entry: { type: string; udfPath?: string }) =>
          entry.type === "Add" && entry.udfPath === "hallPolls:current",
      );
      if (!query) return;
      publish = (value, querySet = version.querySet) => {
        const ts = Buffer.alloc(8);
        ts.writeBigUInt64LE(BigInt(++timestamp));
        const endVersion = { ...version, querySet, ts: ts.toString("base64") };
        socket.send(
          JSON.stringify({
            type: "Transition",
            startVersion: version,
            endVersion,
            modifications: [
              {
                type: "QueryUpdated",
                queryId: query.queryId,
                value,
                logLines: [],
                journal: null,
              },
            ],
          }),
        );
        version = endVersion;
      };
      publish(poll, request.newVersion);
    });
  });
  await page.route("**/api/assembly-time", (route) =>
    route.fulfill({
      json: {
        now,
        schedule: {
          on: Date.UTC(2026, 11, 9, 23),
          start: 9 * 60,
          end: 17 * 60,
          paused: false,
        },
      },
    }),
  );
  await page.route("**/api/assembly-results?*", (route) =>
    route.fulfill({
      json: {
        term: directory.term,
        weekStart,
        firstWeek: weekStart,
        archived: false,
        updatedAt: now,
        intervalMinutes: 10,
        nextAt: null,
        profiles: [],
        totals: [assemblyResult],
      },
    }),
  );
  await page.route("http://127.0.0.1:3211/hall-vote", (route) =>
    route.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      json: { status: "ok", cooldown: null, serverNow: now },
    }),
  );

  await page.goto(`${assembly}#centralni-hol`);
  const hall = page.getByRole("dialog", { name: "Централни хол", exact: true });
  const cards = hall.getByRole("list", { name: "Кандидати у анкети" });
  await expect(cards.getByText("Бојан · Гласова: 5")).toBeAttached();
  const rankingButton = hall.getByRole("button", {
    name: "Ранг-листа",
    exact: true,
  });
  await rankingButton.press("Space");
  const ranking = page.getByRole("dialog", {
    name: "Ранг-листа централног хола",
  });
  const cells = ranking.locator("tbody td");
  await expect(cells).toHaveText([
    "1",
    "Бојан",
    "5",
    "1",
    "Вера",
    "5",
    "3",
    deputy.name,
    "2",
  ]);
  publish!({
    ...poll,
    resultsVersion: 2,
    options: poll.options.map((option) =>
      option.id === "1" ? { ...option, votes: 6 } : option,
    ),
  });
  await expect(cells).toHaveText([
    "1",
    deputy.name,
    "6",
    "2",
    "Бојан",
    "5",
    "2",
    "Вера",
    "5",
  ]);
  await ranking.screenshot({ path: testInfo.outputPath("hall-ranking.png") });
  await page.keyboard.press("Escape");
  await expect(rankingButton).toBeFocused();

  await page.goto(`${assembly}?lcd=static#sala-3d`);
  const chamber = page.getByRole("dialog", { name: "Поглед са седишта" });
  const scene = chamber.locator(".assembly-seat-scene");
  const openNotice =
    /Данашње гласање је завршено\. Гласајте за премијера\/премијерку у великој сали\.$/;
  await expect(scene).toHaveAccessibleDescription(openNotice);
  await expect(scene).toBeFocused();
  await scene.screenshot({
    path: testInfo.outputPath("assembly-voting-display.png"),
  });
  publish!({ ...poll, revision: 2, status: "paused", nextRefreshAt: null });
  await expect(scene).toHaveAccessibleDescription(
    /Данашње гласање је завршено\.$/,
  );
  publish!({ ...poll, revision: 3 });
  await expect(scene).toHaveAccessibleDescription(openNotice);

  await chamber
    .getByRole("button", { name: "Ранг-листа", exact: true })
    .press("Space");
  const assemblyRanking = page.getByRole("dialog", {
    name: "Ранг-листа",
    exact: true,
  });
  const weekly = assemblyRanking.getByRole("tabpanel", { name: "Ова недеља" });
  const deputyRow = weekly.locator("tbody tr").filter({ hasText: deputy.name });
  await expect(deputyRow.getByRole("cell")).toHaveText([
    "1",
    "85",
    "87",
    "2",
    "7,25",
    "12",
  ]);
  await expect(
    assemblyRanking.getByRole("table", { name: "Ранг-листа по нето поенима" }),
  ).toBeVisible();
  await expect(assemblyRanking.getByText("Бојан", { exact: true })).toHaveCount(
    0,
  );
});
