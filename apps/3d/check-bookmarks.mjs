import { chromium, expect } from "@playwright/test";
const main = process.env.MAIN || "https://pravonadlanu.com",
  model = process.env.MODEL || "https://3d.pravonadlanu.com",
  dir = main + "/institucije/skupstina",
  scene = model + "/modeli/skupstina";
const b = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
try {
  const p = await b.newPage();
  p.setDefaultTimeout(45000);
  await p.route("**/*", (r) =>
    r.request().method() === "POST" &&
    new URL(r.request().url()).hostname.endsWith(".convex.site")
      ? r.abort()
      : r.continue(),
  );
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
  await p
    .getByRole("radio", { name: /Чупић Александар/ })
    .first()
    .press("Enter");
  await expect(p).toHaveURL(scene + "#sala-3d-poslanik-1487", {
    timeout: 30000,
  });
  console.log("directory deputy");
  await p.goto(dir, { waitUntil: "domcontentloaded" });
  await p.locator(".assembly-empty-seat").first().press("Enter");
  await p.waitForURL(scene + "#sala-3d-mesto-*");
  await expect(
    p.getByRole("button", { name: "Табела", exact: true }),
  ).toBeVisible();
  console.log("empty seat", p.url());
} finally {
  await b.close();
}
