import { expect, test } from "@playwright/test";
import directory from "../../content/assembly-directory.json" with { type: "json" };
import { assemblyVotingWeek } from "../../src/lib/assembly-voting-week";

test.skip(
  process.env.ASSEMBLY_DIALOG_FIXTURE !== "1",
  "Requires the voting fixture build.",
);

for (const warning of [false, true]) {
  test(`${warning ? "warning" : "rating"} choices respond before the eligibility request finishes`, async ({
    page,
  }, testInfo) => {
    const now = Date.parse("2026-12-10T17:10:00Z");
    const member = directory.members[0];
    const credential = crypto.randomUUID();
    await page.clock.setFixedTime(now);
    await page.addInitScript(
      (value) => localStorage.setItem("assembly-rating-guest", value),
      credential,
    );
    await page.routeWebSocket("**/api/assembly-live", () => {});
    await page.route("**/api/assembly-time", (route) =>
      route.fulfill({
        headers: { "Access-Control-Allow-Origin": "*" },
        json: {
          now,
          schedule: {
            on: Date.parse("2026-12-09T23:00:00Z"),
            start: 1080,
            end: 1200,
            paused: false,
          },
        },
      }),
    );
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let reads = 0;
    const writes: unknown[] = [];
    await page.route("**/assembly-ratings", async (route) => {
      const body = route.request().postDataJSON();
      if (body.operation === "read") {
        reads++;
        await gate;
      } else writes.push(body);
      await route.fulfill({
        headers: { "Access-Control-Allow-Origin": "*" },
        json: {
          status: "ok",
          rating: {
            registered: true,
            score: null,
            nextVoteAt: null,
            nextWarningAt: null,
          },
          allowance: {
            vote: 12,
            warning: 5,
            usedScores: [],
            resetsAt: assemblyVotingWeek(now).endsAt,
            full: false,
          },
          cooldown: null,
        },
      });
    });
    await page.goto(
      `/institucije/skupstina/glasanje?view=${warning ? "warning" : "rating"}&deputy=${member.id}`,
    );
    await expect.poll(() => reads).toBe(1);
    const choice = page.getByRole("button", {
      name: warning ? "Потврди опомену" : "12",
      exact: true,
    });
    try {
      await expect(choice).toBeVisible({ timeout: 1000 });
      await expect(choice).toBeEnabled();
      if (!warning) {
        await expect(
          page.getByText("Сваку оцену можете дати једном у овој рунди.", {
            exact: true,
          }),
        ).toBeVisible({ timeout: 1000 });
        await expect(page.getByRole("toolbar")).toHaveAttribute(
          "data-single-use",
          "",
        );
      }
      await page.screenshot({ path: testInfo.outputPath("ballot-ready.png") });
      await choice.click();
      await expect(
        page.getByText(warning ? "Чување опомене…" : "Чување оцене…", {
          exact: true,
        }),
      ).toHaveCount(0);
      expect(writes).toHaveLength(0);
    } finally {
      release();
    }
    await expect.poll(() => writes.length).toBe(1);
    expect(reads).toBe(1);
    await expect(
      page.getByText(
        warning ? "Опомена је забележена." : "Оцена је забележена.",
        { exact: true },
      ),
    ).toBeVisible();
  });
}

for (const blocked of ["cooldown", "used-score"] as const) {
  test(`an early selection respects ${blocked} eligibility`, async ({
    page,
  }) => {
    const now = Date.parse("2026-12-10T17:10:00Z");
    await page.clock.setFixedTime(now);
    await page.addInitScript(() =>
      localStorage.setItem("assembly-rating-guest", "a".repeat(36)),
    );
    await page.routeWebSocket("**/api/assembly-live", () => {});
    await page.route("**/api/assembly-time", (route) =>
      route.fulfill({
        headers: { "Access-Control-Allow-Origin": "*" },
        json: {
          now,
          schedule: {
            on: Date.parse("2026-12-09T23:00:00Z"),
            start: 1080,
            end: 1200,
            paused: false,
          },
        },
      }),
    );
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let writes = 0;
    await page.route("**/assembly-ratings", async (route) => {
      if (route.request().postDataJSON().operation === "write") writes++;
      await gate;
      await route.fulfill({
        headers: { "Access-Control-Allow-Origin": "*" },
        json: {
          status: "ok",
          rating: {
            registered: true,
            score: null,
            nextVoteAt: null,
            nextWarningAt: null,
          },
          allowance: {
            vote: 11,
            warning: 5,
            usedScores: blocked === "used-score" ? [12] : [],
            resetsAt: now + 3600000,
            full: false,
          },
          cooldown:
            blocked === "cooldown"
              ? { source: "network", remainingMs: 3600000 }
              : null,
        },
      });
    });
    await page.goto(
      `/institucije/skupstina/glasanje?view=rating&deputy=${directory.members[0].id}`,
    );
    try {
      await page.getByRole("button", { name: "12", exact: true }).click();
    } finally {
      release();
    }
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      blocked === "cooldown"
        ? "Са ове мреже је већ забележен глас."
        : "Ова оцена је већ искоришћена у овој рунди.",
    );
    expect(writes).toBe(0);
  });
}
