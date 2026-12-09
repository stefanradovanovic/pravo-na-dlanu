import { expect, test } from "@playwright/test";
import directory from "../../content/assembly-directory.json" with { type: "json" };
import { assemblyVotingWeek } from "../../src/lib/assembly-voting-week";

test.skip(
  process.env.ASSEMBLY_MODEL_FIXTURE !== "1",
  "Requires the 3D fixture preview.",
);

for (const label of ["Додели бодове", "Опомени"]) {
  test(`${label} includes ready controls on the first paint while identity is pending`, async ({
    page,
    hasTouch,
  }, testInfo) => {
    const now = Date.parse("2026-12-10T17:10:00Z");
    await page.clock.setFixedTime(now);
    await page.routeWebSocket("**/api/assembly-live", () => {});
    await page.routeWebSocket("wss://*.convex.cloud/**", () => {});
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
    const weekStart = assemblyVotingWeek(now).startsAt;
    await page.route("**/api/assembly-results?*", (route) =>
      route.fulfill({
        json: {
          term: directory.term,
          weekStart,
          firstWeek: weekStart,
          updatedAt: now,
          nextAt: null,
          intervalMinutes: 10,
          archived: false,
          profiles: [],
          totals: [],
        },
      }),
    );
    let release!: () => void;
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/assembly-voter", async (route) => {
      await blocked;
      await route.abort();
    });
    await page.addLocatorHandler(
      page.getByRole("button", { name: /^Затвори (резултате|обавештење)$/ }),
      () => page.keyboard.press("Escape"),
    );
    await page.goto("/skupstina#sala-3d-poslanik-1487", {
      waitUntil: "domcontentloaded",
    });
    const trigger = page.getByRole("button", { name: label, exact: true });
    await trigger.evaluate((element) => {
      element.addEventListener(
        "click",
        () => {
          const started = performance.now();
          requestAnimationFrame(() => {
            const modal = [
              ...document.querySelectorAll<HTMLElement>(
                "[data-assembly-rating-dialog]",
              ),
            ].find((node) => node.getClientRects().length > 0);
            const backdrop = modal?.previousElementSibling;
            document.documentElement.dataset.modalFirstPaint = JSON.stringify({
              visible: Boolean(modal),
              opacity: modal ? getComputedStyle(modal).opacity : null,
              scale: modal ? getComputedStyle(modal).scale : null,
              backdropOpacity: backdrop
                ? getComputedStyle(backdrop).opacity
                : null,
              loading: Boolean(modal?.textContent?.includes("Учитавање…")),
              frames: modal?.querySelectorAll("iframe").length,
              scores: modal?.querySelectorAll(".assembly-rating-score").length,
              warning: modal?.textContent?.includes("Потврди опомену"),
              instruction: modal?.textContent?.includes(
                "Сваку оцену можете дати једном у овој рунди.",
              ),
              elapsed: performance.now() - started,
            });
          });
        },
        { once: true, capture: true },
      );
    });
    try {
      if (hasTouch) await trigger.tap({ noWaitAfter: true });
      else await trigger.click({ noWaitAfter: true });
      await page.waitForFunction(() =>
        Boolean(document.documentElement.dataset.modalFirstPaint),
      );
      const firstPaint = await page.evaluate(() =>
        JSON.parse(document.documentElement.dataset.modalFirstPaint!),
      );
      await testInfo.attach("first-paint", {
        body: JSON.stringify(firstPaint),
        contentType: "application/json",
      });
      expect(firstPaint).toMatchObject({
        visible: true,
        opacity: "1",
        backdropOpacity: "1",
        loading: false,
        frames: 0,
      });
      expect(["none", "1"]).toContain(firstPaint.scale);
      if (label === "Опомени") expect(firstPaint.warning).toBe(true);
      else expect(firstPaint).toMatchObject({ scores: 12, instruction: true });
      const dialog = page.getByRole("dialog", {
        name: label === "Опомени" ? "Опомена за посланика" : label,
        exact: true,
      });
      await expect(dialog.getByRole("status")).toHaveCount(0);
      await page.screenshot({
        path: testInfo.outputPath("native-ballot.png"),
      });
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(trigger).toBeFocused();
    } finally {
      release();
    }
  });
}
