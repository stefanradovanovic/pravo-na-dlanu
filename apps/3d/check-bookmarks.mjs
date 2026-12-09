import { chromium, expect } from "@playwright/test";
const main = process.env.MAIN || "https://pravonadlanu.com",
  model = process.env.MODEL || "https://3d.pravonadlanu.com",
  dir = main + "/institucije/skupstina",
  scene = model + "/skupstina";
const b = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
try {
  const p = await b.newPage();
  p.setDefaultTimeout(45000);
  async function waitForInteractiveMap() {
    const zoom = p.getByRole("button", { name: "Увећај мапу" }).first();
    await expect(async () => {
      await zoom.click();
      await expect(
        p.getByRole("button", { name: "Умањи мапу" }).first(),
      ).toBeEnabled({ timeout: 1000 });
    }).toPass({ timeout: 30000 });
    await p
      .getByRole("button", { name: "Врати почетни приказ" })
      .first()
      .click();
  }
  await p.route("**/*", (r) =>
    r.request().method() === "POST" &&
    new URL(r.request().url()).hostname.endsWith(".convex.site")
      ? r.abort()
      : r.continue(),
  );
  await p.goto(model + "/modeli/skupstina?from=bookmark#kabinet-predsednika", {
    waitUntil: "domcontentloaded",
  });
  await expect(p).toHaveURL(scene + "?from=bookmark#kabinet-predsednika");
  await p.goto(scene + "#mapa-poslanika", { waitUntil: "domcontentloaded" });
  await expect(p).toHaveURL(dir + "#mapa-poslanika", { timeout: 30000 });
  for (const [hash, label] of [
    ["#sala-3d-poslanik-1487", "Чупић Александар"],
    ["#centralni-hol", "Централни хол"],
    ["#kabinet-predsednika", "Кабинет председника"],
    ["#sala-3d", "Чупић Александар"],
  ]) {
    await p.goto(dir + hash, { waitUntil: "domcontentloaded" });
    await expect(p).toHaveURL(scene + hash, { timeout: 30000 });
    await expect(p.getByText(label, { exact: false }).first()).toBeAttached({
      timeout: 45000,
    });
    console.log("bookmark", hash);
  }
  await p.goto(dir + "#mapa-poslanika", { waitUntil: "domcontentloaded" });
  await expect(p.locator("#mapa-poslanika")).toBeVisible();
  await expect(p).toHaveURL(dir + "#mapa-poslanika");
  await waitForInteractiveMap();
  await p
    .getByRole("radio", { name: /Чупић Александар/ })
    .first()
    .press("Enter");
  await expect(p).toHaveURL(scene + "#sala-3d-poslanik-1487", {
    timeout: 30000,
  });
  console.log("directory deputy");
  await p.getByRole("button", { name: "Табела", exact: true }).click();
  await p.getByRole("tab", { name: "Моје оцене" }).click();
  const grades = p.locator('iframe[src*="/glasanje?view=personal"]');
  await expect(
    grades.contentFrame().locator("main[data-embedded]"),
  ).toBeVisible({ timeout: 45000 });
  await expect(grades).toHaveAttribute("src", dir + "/glasanje?view=personal");
  await expect(
    p.getByText(/Отвори моје оцене|Отвори у новој картици/),
  ).toHaveCount(0);
  console.log("personal grades open directly");
  await p.goto(dir, { waitUntil: "load" });
  await waitForInteractiveMap();
  await p.locator(".assembly-empty-seat").first().press("Enter");
  await p.waitForURL(scene + "#sala-3d-mesto-*");
  await expect(
    p.getByRole("button", { name: "Табела", exact: true }),
  ).toBeVisible();
  console.log("empty seat", p.url());
} finally {
  await b.close();
}
