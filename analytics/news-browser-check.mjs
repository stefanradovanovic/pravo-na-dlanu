import assert from "node:assert/strict";
import { chromium } from "playwright";

const origin =
  "http://127.0.0.1:" + (process.env.ASSEMBLY_DASHBOARD_PORT || 8788);
const url = origin + "/admin";
const endpoint = url + "/news-topics";
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  await page.goto(url);
  const picker = page.getByRole("combobox", { name: "Просторија" });
  assert.equal(await page.getByRole("link", { name: "Вести" }).count(), 0);
  await picker.click();
  await page.getByRole("option", { name: "Вести" }).click();
  await page.waitForURL(url + "#news");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const rem = button("РЕМ");
  await rem.waitFor();
  assert.equal(
    await page.getByRole("region", { name: "Закачене вести" }).count(),
    0,
  );
  const pinEndpoint = url + "/news-pins";
  const publicPins = origin + "/api/news-pins";
  const { day } = await (await page.request.get(publicPins)).json();
  const pin = { day, id: "vest-" + day + "-test", pinned: true };
  for (const [source, body, status] of [
    ["https://example.org", pin, 403],
    [origin, { ...pin, id: "invalid" }, 400],
    [origin, { ...pin, day: "2000-01-01" }, 409],
  ]) {
    const response = await page.request.post(pinEndpoint, {
      headers: { Origin: source },
      data: body,
    });
    assert.equal(response.status(), status);
  }
  for (const pinned of [true, false]) {
    const response = await page.request.post(pinEndpoint, {
      headers: { Origin: origin },
      data: { ...pin, pinned },
    });
    assert.equal(response.status(), 200);
    const saved = await (await page.request.get(publicPins)).json();
    assert.equal(saved.ids.includes(pin.id), pinned);
  }
  const before = await (await page.request.get(endpoint)).json();
  assert.equal(await rem.getAttribute("aria-pressed"), "true");
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    assert.equal(await page.evaluate(() => document.body.scrollWidth), width);
  }
  await page.getByLabel("Пробни наслов").fill("Sednica Saveta REM-a");
  await page.getByText("Прати · РЕМ").waitFor();
  await button("Додај тему").click();
  await page.getByLabel("Назив теме").fill("Пробна тема");
  await button("Додај на списак").click();
  await button("Пробна тема").waitFor();
  assert.equal(await page.locator(".topic-row summary").count(), 0);
  const rows = page.locator(".topic-group").first().locator(".topic-row");
  const regular = page
    .locator(".topic-group")
    .nth(1)
    .locator(".topic-row")
    .first();
  assert.equal(
    (await rows.first().boundingBox()).width,
    (await regular.boundingBox()).width,
  );
  await page.getByLabel("Пробни наслов").fill("Razgovori o probnoj temi");
  await page.getByText("Прати · Пробна тема").waitFor();
  await page.getByLabel("Пробни наслов").fill("Sednica Saveta REM-a");
  await button("Пробна тема").click();
  await button("Уклони тему Пробна тема").click();
  assert.equal(await button("Пробна тема").count(), 0);
  await button("Поништи измене").click();
  await rem.click();
  await page.getByText("Прескочи · РЕМ").waitFor();
  await button("Сачувај правила").click();
  await page.getByText(/Сачувано\./).waitFor();
  await page.reload();
  await rem.waitFor();
  assert.equal(await picker.innerText(), "Вести");
  assert.equal(await rem.getAttribute("aria-pressed"), "false");
  const stale = await page.request.post(endpoint, {
    headers: { Origin: origin },
    data: before,
  });
  assert.equal(stale.status(), 409);
  const other = await page.request.post(endpoint, {
    headers: { Origin: "https://example.org" },
    data: before,
  });
  assert.equal(other.status(), 403);
  await rem.click();
  await button("Сачувај правила").click();
  await page.getByText(/Сачувано\./).waitFor();
  assert.deepEqual(
    (await (await page.request.get(endpoint)).json()).rules,
    before.rules,
  );
  console.log("Verified topic changes, reload, conflicts, origin and layout.");
} finally {
  await browser.close();
}
