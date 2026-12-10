import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  args: ["--disable-webgl"],
});
async function isolateChat(page) {
  await page.route("**/api/assembly-time", (route) =>
    route.fulfill({ status: 503 }),
  );
  await page.routeWebSocket("**/api/assembly-live", () => {});
}
const messageField = (page) =>
  page.getByRole("textbox", { name: "Порука", exact: true });
const sendButton = (page) =>
  page.getByRole("button", { name: "Пошаљи", exact: true });
const closeChat = (page) => page.locator(".chat-surface > header").press("Escape");
try {
  const guest = await browser.newPage({
      deviceScaleFactor: 0.5,
      viewport: { width: 390, height: 844 },
    }),
    admin = await browser.newPage({ deviceScaleFactor: 0.5 });
  for (const page of [guest, admin]) {
    page.setDefaultTimeout(60000);
    await isolateChat(page);
    page.on("pageerror", (e) => console.log(e.message.slice(0, 150)));
    await page.goto("http://127.0.0.1:3000/skupstina", {
      waitUntil: "domcontentloaded",
    });
  }
  const launcher = admin.getByLabel("Отвори разговор");
  const card = admin.locator(".assembly-seat-deputy");
  await card.waitFor();
  await messageField(admin).waitFor();
  assert.equal(await sendButton(admin).isVisible(), false);
  await closeChat(admin);
  const launcherBox = await launcher.boundingBox();
  const cardArtwork = await card
    .locator(".assembly-seat-portrait")
    .boundingBox();
  const paintedCardBottom = cardArtwork.y + (cardArtwork.height * 266) / 270;
  assert.ok(
    Math.abs(launcherBox.y + launcherBox.height - paintedCardBottom) < 1,
  );
  assert.equal(
    await launcher.locator("svg").getAttribute("fill"),
    "currentColor",
  );
  assert.equal(
    await card
      .locator(".assembly-seat-glow")
      .evaluate((element) => getComputedStyle(element).clipPath),
    "none",
  );
  await launcher.click();
  const moderatorContext = await browser.newContext({ deviceScaleFactor: 0.5 });
  const moderator = await moderatorContext.newPage();
  await isolateChat(moderator);
  await moderator.goto("http://127.0.0.1:3000/skupstina", {
    waitUntil: "domcontentloaded",
  });
  await messageField(moderator).waitFor();
  await moderator.getByText("Уживо", { exact: true }).waitFor();
  assert.equal(await moderator.getByLabel("Подешавања разговора").count(), 0);
  const dashboard = await moderatorContext.newPage();
  await dashboard.goto("http://127.0.0.1:8787/admin/analitika#chat", {
    waitUntil: "domcontentloaded",
  });
  const stopChat = dashboard.getByRole("button", { name: "Заустави разговор" });
  const startChat = dashboard.getByRole("button", { name: "Покрени разговор" });
  await stopChat.click();
  try {
    assert.equal(await guest.locator(".chat-surface").count(), 0);
    await guest.getByLabel("Отвори разговор").click();
    await guest.getByText("Разговор је заустављен.").waitFor();
    assert.equal(await sendButton(guest).isVisible(), false);
    await messageField(guest).fill("Проба");
    assert.ok(await guest.getByRole("button", { name: "Пошаљи" }).isDisabled());
  } finally {
    await startChat.click();
  }
  await guest.getByText("Разговор је заустављен.").waitFor({ state: "hidden" });
  assert.equal(await guest.getByLabel("Подешавања разговора").count(), 0);
  assert.equal(
    (
      await guest.request.get("http://127.0.0.1:8787/admin/analitika/chat")
    ).status(),
    403,
  );
  const mobileToggle = guest.locator(".chat-launch");
  const mobileMessage = messageField(guest);
  const mobileSurface = guest.locator(".chat-surface");
  const mobileCard = guest.locator(".assembly-seat-portrait");
  await mobileMessage.waitFor();
  await mobileCard.waitFor({ state: "hidden" });
  assert.equal(await mobileToggle.count(), 0);
  const openSurfaceBounds = await mobileSurface.boundingBox();
  await mobileMessage.press("Escape");
  await sendButton(guest).waitFor({ state: "hidden" });
  await closeChat(guest);
  await mobileToggle.waitFor();
  await mobileCard.waitFor();
  const centeredCard = await mobileCard.boundingBox();
  assert.ok(
    Math.abs(centeredCard.x + centeredCard.width / 2 - guest.viewportSize().width / 2) < 1,
  );
  await guest.mouse.move(8, 300);
  assert.match(await mobileToggle.getAttribute("class"), /ui-button-primary/);
  assert.ok(await mobileToggle.evaluate((toggle) =>
    getComputedStyle(toggle).color === getComputedStyle(toggle.querySelector("svg")).fill,
  ));
  const closedToggleBounds = await mobileToggle.boundingBox();
  assert.ok(
    Math.abs((closedToggleBounds.y + closedToggleBounds.height) -
      (openSurfaceBounds.y + openSurfaceBounds.height)) < 1,
  );
  await mobileToggle.click();
  await mobileCard.waitFor({ state: "hidden" });
  await guest.mouse.click(8, 300);
  await guest.getByRole("button", { name: "Отвори разговор" }).waitFor();
  await mobileCard.waitFor();
  await mobileToggle.click();
  assert.equal((await mobileMessage.boundingBox()).height, 44);
  await mobileMessage.click();
  const nameInput = guest.getByRole("textbox", { name: "Надимак" });
  const editNickname = (page) =>
    page.getByRole("button", { name: "Надимак", exact: true });
  assert.equal((await editNickname(guest).boundingBox()).height, 36);
  assert.equal(await nameInput.count(), 0);
  await editNickname(guest).click();
  await guest.waitForFunction(() =>
    /^Гост \d+$/.test(
      document.querySelector('input[aria-label="Надимак"]')?.value,
    ),
  );
  const name = await nameInput.inputValue();
  assert.equal(await guest.getByRole("textbox", { name: "Порука" }).count(), 0);
  await nameInput.fill("Ова промена се одбацује");
  const cancelNickname = guest.getByRole("button", { name: "Одустани" });
  assert.match(await cancelNickname.getAttribute("class"), /ui-button-outline/);
  await cancelNickname.click();
  await nameInput.waitFor({ state: "detached" });
  assert.equal(
    await guest.getByRole("textbox", { name: "Порука" }).inputValue(),
    "Проба",
  );
  await mobileMessage.blur();
  const mobileHeight = (await mobileMessage.boundingBox()).height;
  await mobileMessage.focus();
  assert.ok((await mobileMessage.boundingBox()).height > mobileHeight);
  const setVisualViewportHeight = (height, afterClick = false) =>
    guest.evaluate(({ height, afterClick }) => {
      const resize = () => {
        if (height === null) {
          delete window.visualViewport.height;
        } else {
          Object.defineProperty(window.visualViewport, "height", {
            value: height,
            configurable: true,
          });
        }
        window.visualViewport.dispatchEvent(new Event("resize"));
      };
      if (afterClick) window.addEventListener("click", resize, { once: true });
      else resize();
    }, { height, afterClick });
  const waitForComposerBottom = (bottom) =>
    guest.waitForFunction((bottom) => {
      const surface = document.querySelector(".chat-surface");
      return (
        surface && Math.abs(bottom - surface.getBoundingClientRect().bottom - 8) < 1
      );
    }, bottom);

  // A browser can resize only the visual viewport when the keyboard opens.
  await setVisualViewportHeight(515);
  await waitForComposerBottom(515);
  await setVisualViewportHeight(null);

  // Once the layout resizes, a smaller visual viewport must not lift the form twice.
  await guest.setViewportSize({ width: 390, height: 515 });
  await setVisualViewportHeight(461);
  await waitForComposerBottom(515);
  await setVisualViewportHeight(null);
  await guest.setViewportSize({ width: 390, height: 844 });
  await guest.waitForFunction(
    () => !document.querySelector(".chat-panel[data-keyboard-docked]"),
  );
  await mobileMessage.blur();
  assert.equal((await mobileMessage.boundingBox()).height, mobileHeight);
  const firstLine = "Проба " + Date.now();
  const body = firstLine + " 🙂\nДруги ред";
  assert.equal(
    await guest
      .getByLabel("Порука", { exact: true })
      .evaluate((el) => el.tagName),
    "TEXTAREA",
  );
  await mobileMessage.fill(firstLine + " ");
  const emojiTrigger = guest.getByRole("button", { name: "Изабери емоџи" });
  const fieldBounds = await mobileMessage.boundingBox();
  const emojiBounds = await emojiTrigger.boundingBox();
  assert.ok(emojiBounds.x >= fieldBounds.x + fieldBounds.width / 2);
  assert.ok(emojiBounds.y >= fieldBounds.y + fieldBounds.height / 2 - 4);
  assert.ok(
    emojiBounds.x + emojiBounds.width <= fieldBounds.x + fieldBounds.width,
  );
  assert.ok(
    emojiBounds.y + emojiBounds.height <= fieldBounds.y + fieldBounds.height,
  );
  await emojiTrigger.click();
  await guest
    .getByRole("textbox", { name: "Претражи емоџије" })
    .fill("blago nasmejano lice");
  // The keyboard may resize the viewport before the next animation frame.
  await setVisualViewportHeight(515, true);
  await guest
    .getByRole("button", { name: "благо насмејано лице", exact: true })
    .click();
  assert.equal(await mobileMessage.inputValue(), firstLine + " 🙂");
  await waitForComposerBottom(515);
  const sendBounds = await sendButton(guest).boundingBox();
  assert.ok(sendBounds.y + sendBounds.height <= 515);
  await setVisualViewportHeight(null);
  await mobileMessage.press("Shift+Enter");
  await guest.keyboard.insertText("Други ред");
  assert.equal(await mobileMessage.inputValue(), body);
  await mobileMessage.press("Enter");
  const received = admin.getByText(body, { exact: true });
  await received.waitFor();
  await sendButton(guest).waitFor({ state: "hidden" });
  const mobilePost = guest.getByText(body, { exact: true });
  await mobilePost.waitFor();
  const mobileBubbleWidth = (await mobilePost.boundingBox()).width;
  const mobileEye = guest.getByRole("button", {
    name: /^(Прикажи|Сакриј) поруке$/,
  });
  const flipCard = guest.getByRole("button", { name: /Окрени картицу/ });
  const cardBack = guest.locator(".assembly-deputy-card-dialog");
  await closeChat(guest);
  assert.equal(await mobileEye.count(), 0);
  await mobilePost.waitFor({ state: "hidden" });
  await flipCard.click();
  await cardBack.waitFor();
  await guest.keyboard.press("Escape");
  await cardBack.waitFor({ state: "hidden" });
  assert.equal(await mobileEye.count(), 0);

  await closeChat(admin);
  await admin.getByRole("button", { name: "Прикажи поруке" }).click();
  await received.waitFor();
  await admin.getByRole("button", { name: "Сакриј поруке" }).click();
  await received.waitFor({ state: "hidden" });
  await launcher.click();

  await guest.getByRole("button", { name: "Отвори разговор" }).click();
  await mobileMessage.click();
  await mobileMessage.waitFor();
  await mobilePost.waitFor();
  assert.equal(await mobileEye.count(), 0);
  assert.equal((await mobilePost.boundingBox()).width, mobileBubbleWidth);
  await stopChat.click();
  try {
    await received.waitFor({ state: "detached" });
    await guest.getByText("Разговор је заустављен.", { exact: true }).waitFor();
    assert.equal(await guest.locator(".chat-rules").count(), 0);
  } finally {
    await startChat.click();
  }
  await received.waitFor();
  await guest.getByText("Уживо", { exact: true }).waitFor();
  assert.equal(
    await admin
      .locator("article[data-own]")
      .filter({ hasText: body.replace("\n", " ") })
      .count(),
    0,
  );
  assert.equal(await sendButton(admin).isVisible(), false);
  const top = await admin
    .locator(".chat-panel")
    .evaluate((el) => el.getBoundingClientRect().top);
  const navBottom = await admin
    .locator(".assembly-seat-nav")
    .evaluate((el) => el.getBoundingClientRect().bottom);
  assert.ok(top > navBottom);
  await guest.getByPlaceholder(/^До следеће поруке: [01]:\d{2}$/).waitFor();
  assert.equal(
    await guest.getByRole("textbox", { name: "Порука" }).inputValue(),
    "",
  );
  assert.ok(await mobileMessage.isVisible());
  await guest
    .locator("article[data-own]")
    .filter({ hasText: body.replace("\n", " ") })
    .waitFor();
  await guest.getByLabel("Порука", { exact: true }).fill("Следећа порука");
  assert.ok(await guest.getByRole("button", { name: "Пошаљи" }).isDisabled());
  await mobileMessage.press("Enter");
  assert.equal(await mobileMessage.inputValue(), "Следећа порука");
  const secondSend = await guest.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const socket = new WebSocket("ws://127.0.0.1:8787/api/assembly-chat");
        const timeout = setTimeout(() => {
          socket.close();
          reject(new Error("No cooldown response"));
        }, 5000);
        socket.onmessage = ({ data }) => {
          const packet = JSON.parse(data);
          if (packet.messages) {
            socket.send(
              JSON.stringify({
                action: "send",
                body: "Друга порука пре истека",
              }),
            );
          } else if (packet.nextSendAt || packet.sent || packet.error) {
            clearTimeout(timeout);
            socket.close();
            resolve(packet);
          }
        };
      }),
  );
  assert.ok(secondSend.nextSendAt > Date.now());
  assert.equal(secondSend.sent, undefined);
  assert.equal(await admin.getByLabel("Подешавања разговора").count(), 0);
  assert.equal(
    await admin.getByRole("button", { name: /Затвори (разговор|поље за поруку)/ }).count(),
    0,
  );
  const adminMessage = messageField(admin);
  assert.equal((await adminMessage.boundingBox()).height, 44);
  await adminMessage.focus();
  await admin.waitForFunction(
    () =>
      document.querySelector(".chat-compose textarea")?.getBoundingClientRect()
        .height >= 84,
  );
  const composer = await admin.locator(".chat-compose").evaluate((form) => {
    const bounds = (selector) => {
      const { right, width, height, top, bottom } = form
        .querySelector(selector)
        .getBoundingClientRect();
      return { right, width, height, top, bottom };
    };
    return {
      textarea: bounds("textarea"),
      nickname: bounds('.chat-compose-footer button[type="button"]'),
      send: bounds('button[type="submit"]'),
      formWidth: form.getBoundingClientRect().width,
    };
  });
  assert.equal(composer.textarea.width, composer.formWidth);
  assert.ok(composer.send.width > composer.send.height);
  assert.ok(composer.send.top >= composer.textarea.bottom);
  assert.equal(composer.send.right, composer.textarea.right);
  assert.equal(composer.nickname.width, composer.send.width);
  assert.ok(composer.textarea.height >= 84 && composer.textarea.height < 88);
  const inset = await adminMessage.evaluate((element) => {
    const { paddingTop, paddingLeft } = getComputedStyle(element);
    return { paddingTop, paddingLeft };
  });
  assert.deepEqual(inset, { paddingTop: "4px", paddingLeft: "8px" });
  await adminMessage.fill(
    Array.from({ length: 9 }, (_, index) => `Ред ${index + 1}`).join("\n"),
  );
  const expanded = await adminMessage.evaluate((element) => ({
    height: element.getBoundingClientRect().height,
    clientHeight: element.clientHeight,
    scrollHeight: element.scrollHeight,
  }));
  assert.ok(expanded.height > composer.textarea.height);
  assert.ok(expanded.scrollHeight <= expanded.clientHeight + 1);
  await adminMessage.fill("Промена надимка");
  await adminMessage.blur();
  await admin.waitForFunction(
    () =>
      document.querySelector(".chat-compose textarea")?.getBoundingClientRect()
        .height === 44,
  );
  assert.equal(await adminMessage.inputValue(), "Промена надимка");
  await editNickname(admin).click();
  const adminName = await admin
    .getByRole("textbox", { name: "Надимак" })
    .inputValue();
  assert.match(adminName, /^Гост \d+$/);
  assert.notEqual(adminName, name);
  const customNickname = "ПробаГост" + Date.now() + "АБ";
  const adminNickname = admin.getByRole("textbox", { name: "Надимак" });
  assert.equal(customNickname.length, 24);
  await adminNickname.fill(customNickname + "В");
  assert.equal(await adminNickname.inputValue(), customNickname);
  await adminNickname.press("Enter");
  await adminNickname.waitFor({ state: "detached" });
  assert.equal(await adminMessage.inputValue(), "Промена надимка");
  await admin.getByRole("button", { name: "Пошаљи", exact: true }).click();
  await guest.getByText(customNickname, { exact: true }).waitFor();
  await moderator.bringToFront();
  await moderator.evaluate(() => window.dispatchEvent(new Event("focus")));
  await messageField(moderator).click();
  const adminBadge = moderator.getByText("Админ ✓", { exact: true });
  await adminBadge.waitFor();
  await moderator.getByText(/^Присутно \d+$/).waitFor();
  assert.equal(await guest.locator(".chat-presence").textContent(), "Уживо");
  await moderator.waitForFunction(() => {
    const badge = document.querySelector(".chat-admin-badge");
    const dot = document.querySelector(".chat-presence-dot");
    if (!badge || !dot) return false;
    const { color, borderColor } = getComputedStyle(badge);
    return color === borderColor && color === getComputedStyle(dot).color;
  });
  const badgeStyle = await adminBadge.evaluate((badge) => {
    const send = badge.parentElement.querySelector(".chat-send");
    const { backgroundColor } = getComputedStyle(badge);
    const { width, height } = badge.getBoundingClientRect();
    const sendBounds = send.getBoundingClientRect();
    return {
      transparent: backgroundColor === "rgba(0, 0, 0, 0)",
      sameSize: width === sendBounds.width && height === sendBounds.height,
    };
  });
  assert.deepEqual(badgeStyle, {
    transparent: true,
    sameSize: true,
  });
  const moderatorSettings = moderator.getByLabel("Подешавања разговора");
  assert.match(
    await moderatorSettings.getAttribute("class"),
    /chat-admin-badge/,
  );
  const adminBody = "Порука модератора " + Date.now();
  await moderator.getByRole("textbox", { name: "Порука" }).fill(adminBody);
  await moderator.getByRole("button", { name: "Пошаљи" }).click();
  await sendButton(moderator).waitFor({ state: "hidden" });
  const nextAdminMessage = messageField(moderator);
  await nextAdminMessage.click();
  assert.equal(
    await nextAdminMessage.getAttribute("placeholder"),
    "Напиши поруку…",
  );
  const nextAdminBody = "Још једна порука модератора " + Date.now();
  await nextAdminMessage.fill(nextAdminBody);
  await moderator.getByRole("button", { name: "Пошаљи" }).click();
  await guest.getByText(nextAdminBody, { exact: true }).waitFor();
  for (const page of [guest, admin]) {
    const message = page
      .locator("article[data-moderator]")
      .filter({ hasText: adminBody });
    assert.equal(
      await message.locator(".chat-message-author > strong").textContent(),
      "Админ",
    );
    const author = await message
      .locator(".chat-message-author > strong")
      .boundingBox();
    const badge = await message
      .locator("[aria-label='Модератор']")
      .boundingBox();
    assert.ok(Math.abs(badge.x - author.x - author.width - 4) < 1);
    assert.ok(
      Math.abs(badge.y + badge.height / 2 - author.y - author.height / 2) < 1,
    );
  }
  await sendButton(moderator).waitFor({ state: "hidden" });
  const moderatedMessage = moderator
    .locator("article")
    .filter({ hasText: body.replace("\n", " ") });
  const messagePadding = await moderatedMessage.evaluate((article) => {
    const bounds = article.getBoundingClientRect();
    const heading = article
      .querySelector(".chat-message-heading")
      .getBoundingClientRect();
    const text = article.querySelector(".chat-message").getBoundingClientRect();
    return {
      top: heading.top - bounds.top,
      bottom: bounds.bottom - text.bottom,
    };
  });
  assert.equal(messagePadding.top, messagePadding.bottom);

  const chatMessages = moderator.locator(".chat-log .chat-message");
  async function expectOnlyMessageRemoved(message, action) {
    const messages = await chatMessages.allTextContents();
    const index = messages.indexOf(message);
    assert.ok(index >= 0);
    messages.splice(index, 1);
    await action.click();
    await moderator
      .getByText(message, { exact: true })
      .waitFor({ state: "detached" });
    assert.deepEqual(await chatMessages.allTextContents(), messages);
  }

  await moderator.getByText(adminBody, { exact: true }).click();
  await expectOnlyMessageRemoved(
    adminBody,
    moderator.getByRole("button", { name: "Обриши поруку" }),
  );
  const gap = await moderator
    .getByText(nextAdminBody, { exact: true })
    .evaluate((message) => {
      const card = message.closest("article");
      const previous = card.previousElementSibling;
      return (
        card.getBoundingClientRect().top -
        previous.getBoundingClientRect().bottom -
        parseFloat(getComputedStyle(previous).marginBlockEnd)
      );
    });
  assert.ok(Math.abs(gap) < 1);

  await moderatedMessage.locator(".chat-message").click();
  const actions = moderator.getByLabel("Радње за " + name);
  assert.equal(await actions.textContent(), name);
  const messageActions = moderator.getByRole("group", {
    name: "Модерација за " + name,
  });
  for (const minutes of [5, 30, 60])
    await messageActions
      .getByRole("button", { name: `Утишај на ${minutes} мин.` })
      .waitFor();
  assert.equal(
    await messageActions
      .getByRole("button", { name: "Утишај на 15 мин." })
      .count(),
    0,
  );
  await messageActions
    .getByRole("button", { name: "Уклони из разговора" })
    .click();
  await guest.getByText("Уклоњени сте из разговора.").waitFor();
  await guest.getByText("Повежи се поново").click();
  await guest.getByText(body, { exact: true }).waitFor();

  await moderator
    .getByRole("button", { name: "Радње за " + customNickname })
    .click();
  await expectOnlyMessageRemoved(
    "Промена надимка",
    moderator.getByRole("button", { name: "Утишај на 30 мин." }),
  );
  await admin.getByText("Утишани сте на 30 мин.").waitFor();
  await admin
    .getByText("Промена надимка", { exact: true })
    .waitFor({ state: "detached" });

  await actions.click();
  moderator.on("dialog", (d) => d.accept());
  await expectOnlyMessageRemoved(
    body,
    messageActions.getByRole("button", { name: "Забрани приступ на 24 сата" }),
  );
  await guest.getByText("Приступ је забрањен.").waitFor();
  await guest.reload({ waitUntil: "domcontentloaded" });
  await guest.getByLabel("Отвори разговор").click();
  await guest.getByText("Приступ је забрањен.").waitFor();
  const moderatorPanel = moderator.locator(".chat-panel");
  await messageField(moderator).click();
  const composerBounds = await moderatorPanel.boundingBox();
  await moderatorSettings.click();
  const liftBan = moderator.getByRole("button", {
    name: name + " · Укини забрану",
  });
  await liftBan.waitFor();
  const settingsBounds = await moderatorPanel.boundingBox();
  assert.ok(settingsBounds.width > composerBounds.width);
  assert.equal(
    settingsBounds.x + settingsBounds.width,
    composerBounds.x + composerBounds.width,
  );
  await liftBan.click();
  await guest.getByText("Повежи се поново").click();
  await guest.getByText(nextAdminBody, { exact: true }).waitFor();
  assert.equal(await guest.getByText(body, { exact: true }).count(), 0);
  await mobileMessage.click();
  await editNickname(guest).click();
  assert.equal(await nameInput.inputValue(), name);
  await moderator.getByText("Готово", { exact: true }).click();
  assert.deepEqual(await moderatorPanel.boundingBox(), composerBounds);
  assert.equal(
    await guest
      .locator(".chat-panel")
      .evaluate((el) => el.getBoundingClientRect().width),
    374,
  );
  console.log("chat passed");
} finally {
  await browser.close();
}
