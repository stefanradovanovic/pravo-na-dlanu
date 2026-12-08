import { expect, test, type Locator } from "@playwright/test";
import directory from "../../content/assembly-directory.json" with { type: "json" };
import {
  officeCandidatePresets,
  type HallPoll,
} from "../../convex/hallPollContract";
import { assemblyVotingWeek } from "../../src/lib/assembly-voting-week";

test.skip(
  process.env.HALL_POLL_FIXTURE !== "1",
  "Requires a build configured for the local Convex fixture at port 3211",
);
test.use({ launchOptions: { args: ["--enable-unsafe-swiftshader"] } });

async function paintedCard(row: Locator) {
  const card = row.locator("canvas.assembly-card-thumbnail");
  await expect(card).toBeInViewport();
  await expect.poll(() => card.evaluate((canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d");
    return ctx?.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data[3];
  })).toBe(255);
  return card;
}

test("doorway displays follow each vote and office cards load before entry", async ({
  page,
  hasTouch,
}, testInfo) => {
  const preset = officeCandidatePresets[0];
  let subscriptions = 0;
  let setOfficeOpen!: (open: boolean) => void;
  let setHallOpen!: (open: boolean) => void;
  await page.routeWebSocket(
    /^ws:\/\/127\.0\.0\.1:321[01]\/api\/[^/]+\/sync$/,
    (socket) => {
      socket.onMessage((message) => {
        const request = JSON.parse(message.toString());
        if (request.type !== "ModifyQuerySet") return;
        for (const query of request.modifications) {
          if (query.udfPath !== "hallPolls:current") continue;
          const office = query.args[0]?.room === "office";
          if (office) subscriptions++;
          const now = Date.now();
          const poll: HallPoll = {
            id: office ? "office-preview" : "hall-preview",
            revision: 1,
            question: "Избор председника",
            ticker: "Избор председника",
            status: "open",
            options: [
              office
                ? {
                    id: "1",
                    label: preset.label,
                    votes: 4,
                    presetId: preset.id,
                    portraitUrl: preset.portraitUrl,
                  }
                : { id: "1", label: "Ана", votes: 4 },
            ],
            resultsVersion: 1,
            winnerIds: [],
            refreshMinutes: 15,
            refreshedAt: now,
            nextRefreshAt: now + 900_000,
          };
          let version = { querySet: 0, ts: "AAAAAAAAAAA=", identity: 0 };
          let revision = 0;
          const publish = (open: boolean) => {
            const ts = Buffer.alloc(8);
            ts.writeBigUInt64LE(BigInt(++revision));
            const endVersion = {
              querySet: request.newVersion,
              ts: ts.toString("base64"),
              identity: 0,
            };
            socket.send(
              JSON.stringify({
                type: "Transition",
                startVersion: version,
                endVersion,
                modifications: [
                  {
                    type: "QueryUpdated",
                    queryId: query.queryId,
                    value: open
                      ? { ...poll, revision }
                      : {
                          ...poll,
                          revision,
                          status: "paused",
                          nextRefreshAt: null,
                        },
                    logLines: [],
                    journal: null,
                  },
                ],
              }),
            );
            version = endVersion;
          };
          if (office) setOfficeOpen = publish;
          else setHallOpen = publish;
          publish(true);
        }
      });
    },
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  // The introductory notice can expire between locating it and clicking close.
  await page.addLocatorHandler(
    page.getByRole("button", { name: /^Затвори (резултате|обавештење)$/ }),
    () => page.keyboard.press("Escape"),
  );
  await page.goto("/institucije/skupstina#sala-3d");
  await expect.poll(() => subscriptions).toBeGreaterThan(0);
  const hallDoor = page.getByRole("button", {
    name: "Главни хол",
    exact: true,
  });
  await expect(hallDoor).toHaveAccessibleDescription(
    "гласање за премијера је у току",
  );
  setHallOpen(false);
  await expect(hallDoor).toHaveAccessibleDescription("");
  setHallOpen(true);
  await expect(hallDoor).toHaveAccessibleDescription(
    "гласање за премијера је у току",
  );
  const door = page.getByRole("button", {
    name: "Кабинет председника",
    exact: true,
  });
  if (hasTouch) {
    const canvas = page.locator(".assembly-seat-scene");
    for (let turn = 0; turn < 4; turn++) await canvas.press("ArrowLeft");
  }
  await expect(door).toBeVisible();
  const invitation = page.getByText(
    /Гласајте за председника Србије у Кабинету председника/,
  );
  await expect(door).toHaveAccessibleDescription("гласање је у току");
  await expect(invitation).toBeAttached();
  setOfficeOpen(false);
  await expect(door).toHaveAccessibleDescription("");
  await expect(invitation).toHaveCount(0);
  setOfficeOpen(true);
  await expect(door).toHaveAccessibleDescription("гласање је у току");
  await expect(invitation).toBeAttached();
  const beforeEntry = subscriptions;
  if (hasTouch) await door.tap();
  else await door.press("Enter");
  await expect(
    page.getByRole("list", { name: "Кандидати у анкети" }).getByRole("listitem"),
  ).toHaveText(new RegExp(`${preset.label} .* · Гласова: 4`));
  await expect(page.getByText(/Пресек гласања: \d+:\d+/)).toBeAttached();
  expect(subscriptions).toBe(beforeEntry);

  const office = page.getByRole("dialog", { name: "Кабинет председника" });
  await office.getByRole("button", { name: "Табела", exact: true }).click();
  const ranking = page.getByRole("dialog", {
    name: "Табела Кабинета председника",
  });
  await expect(ranking.getByRole("button", { name: preset.label })).toBeEnabled();
  const card = await paintedCard(
    ranking.getByRole("row", { name: new RegExp(preset.label) }),
  );
  await ranking.screenshot({ path: testInfo.outputPath("office-ranking.png") });
  const { x, y, width, height } = (await card.boundingBox())!;
  if (hasTouch) await page.touchscreen.tap(x + width / 2, y + height / 2);
  else await page.mouse.click(x + width / 2, y + height / 2);
  await expect(ranking).toBeHidden();
  await expect(page).toHaveURL(/#kabinet-predsednika$/);
  await expect(office.getByText(`Изабрана картица: ${preset.label}`)).toBeAttached();
  await expect(office.getByRole("button", { name: "Гласај", exact: true })).toBeInViewport();
});

test("the Assembly replaces its final results with a shortcut to the open hall poll after ten minutes", async ({
  page,
}, testInfo) => {
  const assembly = "/institucije/skupstina";
  const close = Date.UTC(2026, 11, 10, 16);
  const now = close + 7 * 60_000;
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
  await page.clock.install({ time: new Date(now) });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.routeWebSocket("**/api/assembly-live", () => {});
  await page.routeWebSocket(/^ws:\/\/127\.0\.0\.1:321[01]\/api\/[^/]+\/sync$/, (socket) => {
    let version = { querySet: 0, ts: "AAAAAAAAAAA=", identity: 0 };
    let timestamp = 0;
    socket.onMessage((message) => {
      const request = JSON.parse(message.toString());
      if (request.type !== "ModifyQuerySet") return;
      const query = request.modifications.find(
        (entry: { type: string; udfPath?: string }) =>
          entry.type === "Add" && entry.udfPath === "hallPolls:current",
      );
      if (!query || query.args[0]?.room === "office") return;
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
  await page.route("**/api/assembly-time", async (route) =>
    route.fulfill({
      json: {
        now: await page.evaluate(() => Date.now()),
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
        votingWindow: {
          startsAt: Date.UTC(2026, 11, 10, 8),
          endsAt: close,
          totals: [assemblyResult],
        },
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
    name: "Табела",
    exact: true,
  });
  await rankingButton.press("Space");
  const ranking = page.getByRole("dialog", {
    name: "Табела централног хола",
  });
  const cells = ranking.locator("tbody tr > *");
  const candidate = ranking.getByRole("row").filter({
    has: page.getByText(deputy.name, { exact: true }),
  });
  await expect(candidate.getByRole("cell")).toHaveText(["3", "2"]);
  await expect(candidate.getByRole("img", { name: "Треће место" })).toBeVisible();
  await expect(candidate).toHaveAttribute("data-ranking-place", "3");
  await paintedCard(candidate);
  await paintedCard(ranking.getByRole("row", { name: /Бојан/ }));
  const tiedColors = await ranking.locator('tr[data-ranking-place="1"]').evaluateAll((rows) => rows.map((row) => getComputedStyle(row).backgroundColor));
  expect(tiedColors).toHaveLength(2);
  expect(tiedColors[0]).toBe(tiedColors[1]);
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
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      value: "hidden",
      configurable: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  publish!({
    ...poll,
    resultsVersion: 2,
    options: poll.options.map((option) =>
      option.id === "1" ? { ...option, votes: 6 } : option,
    ),
  });
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      value: "visible",
      configurable: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(
      new PageTransitionEvent("pageshow", { persisted: true }),
    );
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
  await rankingButton.click();
  await expect(candidate.getByRole("cell")).toHaveText(["1", "6"]);
  await expect(candidate.getByRole("img", { name: "Прво место" })).toBeVisible();

  const deputyName = candidate.getByRole("button", { name: deputy.name, exact: true });
  await deputyName.click();
  await expect(page).toHaveURL(/#centralni-hol$/);
  await expect(ranking).toBeHidden();
  await expect(hall.getByText(`Изабрана картица: ${deputy.name}`)).toBeAttached();
  const vote = hall.getByRole("button", { name: "Гласај", exact: true });
  await expect(vote).toBeInViewport();

  // Choosing the same row again focuses the card instead of toggling back to the room overview.
  await rankingButton.click();
  await deputyName.press("Enter");
  await expect(ranking).toBeHidden();
  await expect(vote).toBeInViewport();

  await rankingButton.click();
  await ranking.getByRole("button", { name: "Бојан", exact: true }).click();
  await expect(ranking).toBeHidden();
  await expect(hall.getByText("Изабрана картица: Бојан")).toBeAttached();
  await expect(vote).toBeInViewport();

  await page.goto(`${assembly}?lcd=static#sala-3d`);
  const chamber = page.getByRole("dialog", { name: "Поглед са седишта" });
  const scene = chamber.locator(".assembly-seat-scene");
  const finalResults = chamber.getByRole("region", {
    name: "Недељни резултати",
  });
  const hallNotice = page.getByRole("dialog", {
    name: "Гласање у главном холу",
  });
  const openNotice =
    /Гласање за посланике је затворено · Гласајте за премијера\/премијерку у главном холу\.$/;
  const finishedNotice = /Гласање је завршено\.$/;
  await expect(finalResults.getByRole("table")).toContainText(deputy.name);
  await expect(hallNotice).toHaveCount(0);
  await expect(scene).toHaveAccessibleDescription(openNotice);

  const time = await page.evaluate(() => Date.now());
  await page.clock.fastForward(close + 601_000 - time);
  await expect(finalResults).toHaveCount(0);
  await expect(hallNotice).toHaveAccessibleDescription(
    "Гласање за посланике у великој сали је завршено. За премијера/премијерку можете гласати у главном холу.",
  );
  if (page.viewportSize()!.width >= 768)
    await expect(hallNotice).toHaveCSS("width", "416px");
  await expect(hallNotice.getByRole("table")).toHaveCount(0);
  await hallNotice.screenshot({ path: testInfo.outputPath("hall-notice.png") });
  publish!({ ...poll, revision: 2, status: "paused", nextRefreshAt: null });
  await expect(hallNotice).toHaveCount(0);
  await expect(finalResults).toHaveCount(0);
  publish!({ ...poll, revision: 3 });
  await expect(hallNotice).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(hallNotice).toHaveCount(0);

  await expect(scene).toHaveAccessibleDescription(openNotice);
  await expect(scene).toBeFocused();
  await scene.screenshot({
    path: testInfo.outputPath("assembly-voting-display.png"),
  });
  publish!({ ...poll, revision: 4, status: "paused", nextRefreshAt: null });
  await expect(scene).toHaveAccessibleDescription(finishedNotice);
  publish!({ ...poll, revision: 5 });
  await expect(scene).toHaveAccessibleDescription(openNotice);
  publish!({ ...poll, revision: 6, status: "finished", nextRefreshAt: null });
  await expect(scene).toHaveAccessibleDescription(finishedNotice);
  publish!({ ...poll, revision: 7 });
  await expect(scene).toHaveAccessibleDescription(openNotice);

  await chamber
    .getByRole("button", { name: "Табела", exact: true })
    .press("Space");
  const assemblyRanking = page.getByRole("dialog", {
    name: "Табела",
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
    assemblyRanking.getByRole("table", { name: "Табела по нето поенима" }),
  ).toBeVisible();
  await expect(assemblyRanking.getByText("Бојан", { exact: true })).toHaveCount(
    0,
  );
  await deputyRow.getByRole("link", { name: deputy.name, exact: true }).click();
  await expect(assemblyRanking).toBeHidden();
  await expect(page).toHaveURL(/#sala-3d$/);
  await expect(chamber.getByRole("region", { name: deputy.name, exact: true })).toBeVisible();

  await page.reload();
  await hallNotice
    .getByRole("button", { name: "Пређи у главни хол" })
    .press("Enter");
  await expect(page).toHaveURL(/#centralni-hol$/);
  await expect(cards.getByText("Бојан · Гласова: 5")).toBeAttached();
  const hallScene = hall.locator(".assembly-seat-scene");
  await expect(hallScene).toBeFocused();
  await expect(hallNotice).toHaveCount(0);
  publish!({ ...poll, revision: 2, status: "paused", nextRefreshAt: null });
  await expect(hallScene).toHaveAccessibleDescription(
    "Гласање је тренутно затворено.",
  );
  await hallScene.screenshot({
    path: testInfo.outputPath("paused-hall-lcd.png"),
  });
  publish!({ ...poll, revision: 3 });
  await expect(hallScene).toHaveAccessibleDescription(poll.question);
});
