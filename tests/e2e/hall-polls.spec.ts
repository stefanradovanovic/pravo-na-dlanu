import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import {
  hallInitialTicker,
  hallVoteIntervalMs,
} from "../../convex/hallPollContract";

const dashboardUrl = "http://127.0.0.1:8788/admin/analitika";
const siteOrigin = "http://127.0.0.1:3000";
const voteUrl = "http://127.0.0.1:3211/hall-vote";
test.use({ launchOptions: { args: ["--enable-unsafe-swiftshader"] } });

test("Hall voting enforces the hourly lock and publishes and finishes independently", async ({
  page,
  request,
}) => {
  test.skip(
    !process.env.HALL_POLLS_INTEGRATION,
    "Requires isolated local Convex and dashboard previews",
  );
  test.setTimeout(110_000);
  const statusUrl = dashboardUrl + "/hall-polls";
  const getCurrent = async () => {
    const response = await request.get(statusUrl);
    expect(response.ok()).toBe(true);
    const data = await response.json();
    return data.polls.find(
      (poll: { id: string }) => poll.id === data.currentId,
    );
  };
  expect([undefined, "finished"]).toContain((await getCurrent())?.status);

  await page.goto(dashboardUrl);
  const admin = page.getByRole("region", { name: "Анкете у Централном холу" });
  await admin.getByRole("button", { name: "Нова анкета" }).click();
  await admin
    .getByRole("button", { name: "Учитај предлог за премијера" })
    .click();
  await expect(admin.getByLabel("Текст за ЛЦД екран")).toHaveValue(
    hallInitialTicker,
  );
  await expect(admin.getByLabel("Пресек гласања (минути)")).toHaveValue("15");
  await admin.getByRole("button", { name: "Сачувај нацрт" }).click();
  await admin.getByRole("button", { name: "Отвори гласање" }).click();
  await expect(
    admin.getByRole("button", { name: "Паузирај гласање" }),
  ).toBeVisible();
  const poll = await getCurrent();
  await admin
    .getByLabel("Текст за ЛЦД екран")
    .fill(hallInitialTicker + " · Пробна анкета");
  await admin.getByRole("button", { name: "Сачувај текст" }).click();
  await expect(
    admin.getByRole("button", { name: "Сачувај текст" }),
  ).toBeDisabled();

  const hallPage = await page.context().newPage();
  const credential = randomUUID();
  const testNetwork = randomUUID();
  let releaseVote!: () => void;
  const blockedVote = new Promise<void>((resolve) => {
    releaseVote = resolve;
  });
  await hallPage.addInitScript(
    (id) => localStorage.setItem("assembly-rating-guest", id),
    credential,
  );
  await hallPage.route(voteUrl, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const input = route.request().postDataJSON();
    if (input.operation === "cast" && !input.challenge) await blockedVote;
    const response = await route.fetch({
      headers: {
        ...(await route.request().allHeaders()),
        "x-assembly-rating-fixture-network": testNetwork,
      },
    });
    await route.fulfill({ response });
  });
  await hallPage.route(
    "https://challenges.cloudflare.com/turnstile/v0/api.js?**",
    (route) =>
      route.fulfill({
        contentType: "application/javascript",
        body: [
          "window.turnstile = {",
          "render(node, options) {",
          'if (options.action !== "hall_vote") throw Error("Unexpected Turnstile action");',
          'setTimeout(() => options.callback("XXXX.DUMMY.TOKEN.XXXX"), 0);',
          'return "local-hall-test";',
          "}, remove() {} };",
          "window.assemblyRatingTurnstileReady();",
        ].join("\n"),
      }),
  );
  await hallPage.goto(
    siteOrigin + "/institucije/skupstina?lcd=static#centralni-hol",
  );
  const hall = hallPage.getByRole("dialog", {
    name: "Централни хол",
    exact: true,
  });
  await expect(hall.getByText(/^Пресек гласања: /)).toBeAttached();
  const scene = hall.locator('canvas[tabindex="0"]');
  await expect(scene).toBeVisible();
  const bounds = (await scene.boundingBox())!;
  const first = { x: bounds.width * 0.45, y: bounds.height * 0.64 };
  await scene.click({ position: first });
  const candidates = hall.getByRole("list", { name: "Кандидати у анкети" });
  const localCount = candidates.getByText("Гашић Југослав · Гласова: 1");
  try {
    await hall.getByRole("button", { name: "Гласај", exact: true }).click();
    await expect(localCount).toBeAttached();
    await expect(hall.getByText("+1", { exact: true })).toBeVisible();
  } finally {
    releaseVote();
  }
  const timer = hall.getByRole("button", { name: /^(59:\d\d|60:00)$/ });
  await expect(timer).toBeVisible();
  await expect(
    hallPage.getByRole("dialog", { name: "Провера посетиоца" }),
  ).toHaveCount(0);

  async function tryVote(id: string, network?: string) {
    const result = await request.post(voteUrl, {
      headers: {
        Origin: siteOrigin,
        ...(network && { "x-assembly-rating-fixture-network": network }),
      },
      data: {
        operation: "cast",
        credential: id,
        pollId: poll.id,
        optionId: "1",
      },
    });
    return { status: result.status(), body: await result.json() };
  }
  const duplicate = await tryVote(credential, randomUUID());
  expect(duplicate.status).toBe(429);
  expect(duplicate.body.cooldown.source).toBe("browser");
  expect(
    duplicate.body.cooldown.until - duplicate.body.serverNow,
  ).toBeGreaterThan(hallVoteIntervalMs - 30_000);
  const sameNetwork = await tryVote(randomUUID(), testNetwork);
  expect(sameNetwork.status).toBe(429);
  expect(sameNetwork.body.cooldown).toMatchObject({
    source: "network",
    ownVote: null,
  });

  await timer.click();
  const duplicateNotice = hallPage.getByRole("dialog", {
    name: "Ваш глас је већ забележен",
  });
  const remaining = duplicateNotice.getByText(
    /^Можете поново гласати за \d\d:\d\d\.$/,
  );
  await expect(remaining).toHaveCSS("text-align", "center");
  await duplicateNotice.getByRole("button", { name: "Затвори" }).click();

  await expect(localCount).toBeAttached();
  expect((await getCurrent()).options[1].votes).toBe(0);
  await admin.getByLabel("Пресек гласања (минути)").fill("3");
  await admin.getByRole("button", { name: "Сачувај интервал" }).click();
  await expect(
    admin.getByRole("button", { name: "Сачувај интервал" }),
  ).toBeDisabled();
  await admin.getByRole("button", { name: "Објави пресек сада" }).click();
  await expect(localCount).toBeAttached();
  const snapshot = await getCurrent();
  expect(snapshot.options[1].votes).toBe(1);
  expect(snapshot.nextRefreshAt - snapshot.refreshedAt).toBe(3 * 60_000);

  await admin.getByRole("button", { name: "Паузирај гласање" }).click();
  await expect(
    admin.getByRole("button", { name: "Настави гласање" }),
  ).toBeVisible();
  await expect(hall.getByText(/^Пресек гласања: /)).toHaveCount(0);
  expect((await tryVote(credential)).status).toBe(409);
  await admin.getByRole("button", { name: "Настави гласање" }).click();
  await expect(hall.getByText(/^Пресек гласања: /)).toBeAttached();

  await admin
    .getByRole("button", { name: "Објави победника и заврши" })
    .click();
  await page
    .getByRole("dialog", { name: "Завршити гласање?" })
    .getByRole("button", { name: "Објави и заврши" })
    .click();
  await expect(
    admin.getByText("Гашић Југослав · Победничка опција"),
  ).toBeVisible();
  await expect(
    hall.getByRole("button", { name: "Анкета је завршена" }),
  ).toBeDisabled();
  expect((await getCurrent()).ticker).toContain("Победник: Гашић Југослав");
});
