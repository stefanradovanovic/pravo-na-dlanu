// Run only against an isolated local Convex and Worker preview.
import { chromium } from "playwright";
import assert from "node:assert/strict";
const base = "http://127.0.0.1:8788/admin/analitika",
  url = base + "/hall-polls";
async function post(data, status = 200) {
  const r = await fetch(url, {
    method: "POST",
    headers: {
      Origin: new URL(base).origin,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });
  assert.equal(r.status, status);
  return r.json();
}
const browser = await chromium.launch(),
  page = await browser.newPage({
    viewport: { width: 320, height: 800 },
    hasTouch: true,
    timezoneId: "America/New_York",
  });
page.setDefaultTimeout(7000);
const due = Math.ceil((Date.now() + 30000) / 60000) * 60000;
const local = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Belgrade",
  dateStyle: "short",
  timeStyle: "short",
})
  .format(due)
  .replace(" ", "T");
const ids = new Map();
try {
  for (const room of ["hall", "office"]) {
    await page.goto(base);
    await page.getByRole("combobox", { name: "Просторија" }).click();
    await page
      .getByRole("option", {
        name: room === "hall" ? "Централни хол" : "Кабинет председника",
      })
      .click();
    await page.getByRole("button", { name: "Нова анкета" }).click();
    const question = "Пробно гласање " + due;
    await page.getByLabel("Питање", { exact: true }).fill(question);
    for (const i of [1, 2])
      await page
        .getByLabel(
          (room === "hall" ? "Назив опције " : "Име кандидата ") + i,
          { exact: true },
        )
        .fill("Избор " + i);
    await page.locator("input[type=date]").fill(local.slice(0, 10));
    for (const [name, minute] of [
      ["Почетак", due],
      ["Крај", due + 60000],
    ]) {
      const value = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Europe/Belgrade",
        hour: "2-digit",
        minute: "2-digit",
      }).format(minute);
      await page
        .getByRole("group", { name })
        .getByRole("spinbutton")
        .first()
        .focus();
      for (const digit of value.replace(":", ""))
        await page.keyboard.press(digit);
    }
    await page.getByRole("button", { name: "Закажи гласање" }).click();
    await page.getByRole("button", { name: "Уклони термин" }).waitFor();
    assert.equal(await page.evaluate(() => document.body.scrollWidth), 320);
    const saved = await (await fetch(url + "?room=" + room)).json();
    assert.equal(saved.polls[0].question, question);
    ids.set(room, saved.polls[0].id);
    assert.equal(saved.polls[0].scheduledAt, due);
    assert.equal(saved.polls[0].endsAt, due + 60000);
    await post(
      {
        operation: "create",
        room,
        question: "Преклапање",
        ticker: "",
        refreshMinutes: 15,
        options: [{ label: "За" }, { label: "Против" }],
        timing: { scheduledAt: due, endsAt: due + 60000 },
      },
      409,
    );
    const after = await (await fetch(url + "?room=" + room)).json();
    assert.deepEqual(
      after.polls.map((p) => p.id),
      saved.polls.map((p) => p.id),
    );
    console.log(room, "scheduled");
  }
} finally {
  await browser.close();
}
await new Promise((resolve) => setTimeout(resolve, due - Date.now() + 3000));
for (const [room, pollId] of ids) {
  const data = await (await fetch(url + "?room=" + room)).json(),
    poll = data.polls.find((p) => p.id === pollId);
  assert.equal(data.currentId, pollId);
  assert.equal(poll.status, "open");

  console.log(room, "opened automatically");
}

await new Promise((resolve) => setTimeout(resolve, due + 63000 - Date.now()));
for (const [room, id] of ids) {
  const data = await (await fetch(url + "?room=" + room)).json();
  assert.equal(data.polls.find((p) => p.id === id).status, "finished");
  console.log(room, "closed automatically");
}
