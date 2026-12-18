import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import {
  hallInitialTicker,
  hallVoteIntervalMs,
  type HallPollAdminState,
} from "../../convex/hallPollContract";

const dashboardUrl = "http://127.0.0.1:8788/admin";
const siteOrigin = "http://127.0.0.1:3000";
const voteUrl = "http://127.0.0.1:3211/hall-vote";
test.use({ launchOptions: { args: ["--enable-unsafe-swiftshader"] } });

test("dashboard card edits update an open 3D room and preserve recorded votes", async ({
  page,
  request,
  baseURL,
}, testInfo) => {
  test.skip(
    !process.env.HALL_POLLS_INTEGRATION,
    "Requires isolated Convex, dashboard and 3D previews",
  );
  test.skip(
    testInfo.project.name !== "desktop",
    "Exercises 3D keyboard navigation",
  );
  test.setTimeout(90_000);
  const endpoint = dashboardUrl + "/hall-polls";
  const send = (data: object) =>
    request.post(endpoint, {
      data: { ...data, room: "office" },
      headers: { Origin: new URL(dashboardUrl).origin },
    });
  const read = async (): Promise<HallPollAdminState> => {
    const response = await request.get(`${endpoint}?room=office`);
    expect(response.ok()).toBe(true);
    return response.json();
  };
  const name = "Бранимир Несторовић";
  const added = "Ивица Дачић";
  const created = await send({
    operation: "create",
    question: "Проба уређивања картица",
    ticker: "",
    refreshMinutes: 15,
    options: [
      { label: name, presetId: "branimir-nestorovic" },
      { label: "Други кандидат" },
    ],
  });
  expect(created.ok(), await created.text()).toBe(true);
  const {
    polls: [poll],
  }: HallPollAdminState = await created.json();
  const activePoll = async () =>
    (await read()).polls.find(({ id }) => id === poll.id)!;
  const vote = (optionId: string) =>
    request.post(voteUrl, {
      headers: {
        Origin: baseURL!,
        "x-assembly-rating-fixture-network": randomUUID(),
      },
      data: {
        operation: "cast",
        room: "office",
        pollId: poll.id,
        optionId,
        credential: randomUUID(),
        challenge: "XXXX.DUMMY.TOKEN.XXXX",
      },
    });
  const opened = await send({
    operation: "open",
    pollId: poll.id,
    revision: poll.revision,
  });
  expect(opened.ok(), await opened.text()).toBe(true);
  try {
    const recorded = await vote(poll.options[0].id);
    expect(recorded.ok(), await recorded.text()).toBe(true);
    await page.goto(dashboardUrl + "#office-polls");
    const cards = page.getByRole("region", { name: "Картице у просторији" });
    const guest = await page.context().newPage();
    await guest.goto("/skupstina?lcd=static#kabinet-predsednika");
    const room = guest.getByRole("dialog", { name: "Кабинет председника" });
    const list = room.getByRole("list", { name: "Кандидати у анкети" });
    const canvas = room.locator('canvas[tabindex="0"]');
    await expect(list.getByRole("listitem")).toHaveCount(2);
    await canvas.press("PageDown");
    await expect(room.getByText(`Изабрана картица: ${name}`)).toBeAttached();

    await cards.getByRole("button", { name: `Уклони картицу ${name}` }).click();
    await expect(
      cards.getByRole("button", { name: `Врати картицу ${name}` }),
    ).toBeVisible();
    await expect(list.getByRole("listitem")).toHaveCount(1);
    await expect(room.getByText(`Изабрана картица: ${name}`)).toHaveCount(0);
    expect(await (await vote(poll.options[0].id)).json()).toMatchObject({
      status: "invalid",
    });

    await cards.getByRole("combobox", { name: "Картица за додавање" }).click();
    await page.getByRole("option", { name: added, exact: true }).click();
    await cards.getByRole("button", { name: "Додај картицу" }).click();
    await expect(list.getByText(added, { exact: false })).toBeAttached();
    await canvas.press("PageDown");
    await expect(
      room.getByText("Изабрана картица: Други кандидат"),
    ).toBeAttached();
    await canvas.press("PageDown");
    await expect(room.getByText(`Изабрана картица: ${added}`)).toBeAttached();
    const addedOption = (await activePoll()).options.find(
      ({ label }) => label === added,
    )!;
    expect((await vote(addedOption.id)).ok()).toBe(true);

    await page.reload();
    await expect(
      cards.getByRole("button", { name: `Врати картицу ${name}` }),
    ).toBeVisible();
    await cards.getByRole("button", { name: `Врати картицу ${name}` }).click();
    await page.getByRole("button", { name: "Објави пресек сада" }).click();
    for (const candidate of [name, added]) {
      await expect(
        list.getByRole("listitem").filter({ hasText: candidate }),
      ).toContainText("Гласова: 1");
    }
  } finally {
    const active = await activePoll();
    if (active.status === "open")
      await send({
        operation: "finish",
        pollId: active.id,
        revision: active.revision,
      });
  }
});

test("the office dashboard publishes new and reused cards and keeps voting separate from the hall", async ({
  page,
  request,
}, testInfo) => {
  test.skip(
    !process.env.HALL_POLLS_INTEGRATION,
    "Requires isolated local Convex and dashboard previews",
  );
  test.skip(
    testInfo.project.name !== "desktop",
    "Exercises the dashboard and office keyboard controls",
  );
  test.setTimeout(95_000);
  const endpoint = dashboardUrl + "/hall-polls";
  const command = async (data: object) => {
    const result = await request.post(endpoint, {
      headers: { Origin: new URL(dashboardUrl).origin },
      data,
    });
    expect(result.ok(), await result.text()).toBe(true);
    return result.json();
  };
  const hallDraft = await command({
    operation: "create",
    question: "Проба независног гласања у холу",
    ticker: "",
    refreshMinutes: 15,
    options: [{ label: "Прва опција" }, { label: "Друга опција" }],
  });
  const hallId = hallDraft.polls[0].id;
  const status = async (room?: "office") => {
    const result = await request.get(endpoint + (room ? "?room=office" : ""));
    expect(result.ok()).toBe(true);
    return result.json();
  };
  await command({ operation: "open", pollId: hallId, revision: 0 });
  try {
    await page.goto(dashboardUrl + "#office-polls");
    const admin = page.getByRole("region", {
      name: "Анкете",
    });
    await admin.getByRole("button", { name: "Нова анкета" }).click();
    await admin.getByLabel("Питање").fill("Проба гласања у кабинету");
    await admin
      .getByRole("combobox", { name: "Картица 1", exact: true })
      .click();
    await page
      .getByRole("option", { name: "Саичић Радомир", exact: true })
      .click();
    await admin.getByLabel("Име кандидата 2").fill("Пробни кандидат");
    const samplePortrait = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 220;
      canvas.height = 290;
      const ink = canvas.getContext("2d")!;
      ink.fillStyle = "#d6cbc0";
      ink.fillRect(0, 0, 220, 290);
      ink.fillStyle = "#79665b";
      ink.beginPath();
      ink.arc(110, 104, 48, 0, 2 * Math.PI);
      ink.ellipse(110, 241, 86, 71, 0, 0, 2 * Math.PI);
      ink.fill();
      return canvas.toDataURL("image/png").split(",")[1];
    });
    await admin
      .getByLabel("Фотографија кандидата 2 (необавезно)")
      .setInputFiles({
        name: "probni-portret.png",
        mimeType: "image/png",
        buffer: Buffer.from(samplePortrait, "base64"),
      });
    for (let index = 3; index <= 8; index++) {
      await admin
        .getByRole("button", { name: "Додај кандидата", exact: true })
        .click();
      await admin
        .getByLabel(`Име кандидата ${index}`, { exact: true })
        .fill(`Пробни кандидат ${index}`);
    }
    await admin.getByRole("button", { name: "Сачувај нацрт" }).click();
    await admin.getByRole("button", { name: "Прикажи картице" }).click();
    await expect(
      admin.getByText("Картице су приказане · Гласање још није отворено"),
    ).toBeVisible();
    const office = await status("office");
    const poll = office.polls.find(
      ({ id }: { id: string }) => id === office.currentId,
    );
    expect(poll).toMatchObject({ status: "draft", nextRefreshAt: null });
    expect(poll.options[0]).toMatchObject({
      deputyId: "1527",
      label: "Саичић Радомир",
    });
    expect(poll.options[1]).toMatchObject({
      label: "Пробни кандидат",
      portraitUrl: expect.any(String),
    });
    expect(
      (await request.get(poll.options[1].portraitUrl)).headers()[
        "content-type"
      ],
    ).toContain("image/jpeg");
    expect((await status()).currentId).toBe(hallId);

    const credential = randomUUID();
    const network = randomUUID();
    const guest = await page.context().newPage();
    await guest.addInitScript(
      (id) => localStorage.setItem("assembly-rating-guest", id),
      credential,
    );
    await guest.route(voteUrl, async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      await route.fulfill({
        response: await route.fetch({
          headers: {
            ...(await route.request().allHeaders()),
            "x-assembly-rating-fixture-network": network,
          },
        }),
      });
    });
    await guest.route(
      "https://challenges.cloudflare.com/turnstile/v0/api.js?**",
      (route) =>
        route.fulfill({
          contentType: "application/javascript",
          body: 'window.turnstile={render(n,o){setTimeout(()=>o.callback("XXXX.DUMMY.TOKEN.XXXX"),0);return "office-test"},remove(){}};window.assemblyRatingTurnstileReady();',
        }),
    );
    await guest.goto(
      siteOrigin + "/institucije/skupstina?lcd=static#kabinet-predsednika",
    );
    const room = guest.getByRole("dialog", { name: "Кабинет председника" });
    const list = room.getByRole("list", { name: "Кандидати у анкети" });
    await expect(list.getByRole("listitem")).toHaveCount(8);
    await expect(list.getByText("Пробни кандидат · Гласова: 0")).toBeAttached();
    const canvas = room.locator('canvas[tabindex="0"]');
    await expect(canvas).toBeVisible();
    await canvas.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(done)),
        ),
    );
    await room.screenshot({ path: testInfo.outputPath("office-cards.png") });
    await canvas.press("PageDown");
    await canvas.press("PageDown");
    await expect(
      room.getByText("Изабрана картица: Пробни кандидат"),
    ).toBeAttached();
    const portrait = await guest.evaluate(
      (url) =>
        new Promise<boolean>((resolve) => {
          const image = new Image();
          image.crossOrigin = "anonymous";
          image.onload = () => resolve(true);
          image.onerror = () => resolve(false);
          image.src = url;
        }),
      poll.options[1].portraitUrl,
    );
    expect(portrait).toBe(true);
    await expect(
      room.getByRole("button", { name: "Анкета није отворена" }),
    ).toBeDisabled();
    const closedVote = await request.post(voteUrl, {
      headers: {
        Origin: siteOrigin,
        "x-assembly-rating-fixture-network": network,
      },
      data: {
        operation: "cast",
        room: "office",
        pollId: poll.id,
        optionId: poll.options[1].id,
        credential,
      },
    });
    expect(await closedVote.json()).toMatchObject({ status: "closed" });
    await admin.getByRole("button", { name: "Отвори гласање" }).click();
    await expect(
      admin.getByRole("button", { name: "Паузирај гласање" }),
    ).toBeVisible();
    const voteButton = room.getByRole("button", {
      name: "Гласај",
      exact: true,
    });
    await expect(voteButton).toBeVisible();
    const [accepted] = await Promise.all([
      guest.waitForResponse(
        (response) =>
          response.url() === voteUrl &&
          response.request().method() === "POST" &&
          Boolean(response.request().postDataJSON()?.challenge),
        { timeout: 20_000 },
      ),
      voteButton.click({ timeout: 15_000 }),
    ]);
    expect(accepted.ok()).toBe(true);
    await expect(list.getByText("Пробни кандидат · Гласова: 1")).toBeAttached();
    const hallVote = await request.post(voteUrl, {
      headers: {
        Origin: siteOrigin,
        "x-assembly-rating-fixture-network": network,
      },
      data: { operation: "cast", credential, pollId: hallId, optionId: "1" },
    });
    expect(hallVote.ok()).toBe(true);
  } finally {
    const hall = await status();
    const active = hall.polls.find(({ id }: { id: string }) => id === hallId);
    if (active.status === "open")
      await command({
        operation: "finish",
        pollId: hallId,
        revision: active.revision,
      });
    const office = await status("office");
    const activeOffice = office.polls.find(
      ({ id }: { id: string }) => id === office.currentId,
    );
    if (
      activeOffice?.question === "Проба гласања у кабинету" &&
      activeOffice.status === "open"
    )
      await command({
        room: "office",
        operation: "finish",
        pollId: activeOffice.id,
        revision: activeOffice.revision,
      });
  }
});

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

  await page.goto(dashboardUrl + "#hall-polls");
  const admin = page.getByRole("region", { name: "Анкете" });
  await admin.getByRole("button", { name: "Нова анкета" }).click();
  await admin
    .getByRole("button", { name: "Учитај предлог за премијера" })
    .click();
  const draft = admin.locator("form").filter({
    has: page.getByRole("button", { name: "Сачувај нацрт" }),
  });
  await expect(draft.getByLabel("Текст за ЛЦД екран")).toHaveValue(
    hallInitialTicker,
  );
  await expect(draft.getByLabel("Пресек гласања (минути)")).toHaveValue("15");
  await admin.getByRole("button", { name: "Сачувај нацрт" }).click();
  await admin.getByRole("button", { name: "Отвори гласање" }).click();
  await expect(
    admin.getByRole("button", { name: "Паузирај гласање" }),
  ).toBeVisible();
  const poll = await getCurrent();
  await expect(admin.getByText("Обавештење", { exact: true })).toHaveCount(0);
  await expect(admin.getByLabel("Текст за ЛЦД екран")).toHaveCount(0);
  await admin.getByRole("button", { name: "Измени питање" }).click();
  const question = poll.question + " · Пробна анкета";
  await admin.getByLabel("Питање", { exact: true }).fill(question);
  await admin.getByRole("button", { name: "Сачувај питање" }).click();
  await expect(admin.getByRole("combobox", { name: "Анкета", exact: true })).toContainText(question);
  expect((await getCurrent()).ticker).toBe(hallInitialTicker);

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
  await admin.getByText("Резултати", {exact:true}).click();
  await admin.getByLabel("Пресек гласања (минути)").fill("3");
  await admin.getByRole("button", { name: "Сачувај интервал" }).click();
  await expect(
    admin.getByRole("button", { name: "Сачувај интервал" }),
  ).toBeDisabled();
  await admin.getByRole("button", { name: "Објави пресек сада" }).click();
  await expect(localCount).toBeAttached();
  await expect.poll(async () => (await getCurrent()).options[1].votes).toBe(1);
  const snapshot = await getCurrent();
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
