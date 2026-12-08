import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";

const base = new URL(process.argv[2] ?? "http://127.0.0.1:3000");
const assembly = "https://pravonadlanu.com/institucije/skupstina";
const external = new Set();
const errors = [];
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
});

try {
  const context = await browser.newContext();
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === base.origin) return route.continue();
    external.add(url.origin);
    return route.abort();
  });
  await context.addInitScript(() => {
    const tools = new Map();
    window.testAgentTools = tools;
    Object.defineProperty(document, "modelContext", {
      value: {
        async registerTool(tool) {
          tools.set(tool.name, tool);
        },
        unregisterTool(name) {
          tools.delete(name);
        },
      },
    });
  });

  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (asset) => {
    if (asset.status() >= 400) errors.push(asset.status() + " " + asset.url());
  });
  const response = await page.goto(new URL("/skupstina", base).href);
  assert.equal(response?.status(), 200);
  if (base.hostname.endsWith(".pages.dev")) {
    const headers = response.headers();
    assert.match(headers["x-robots-tag"], /noindex/);
    assert.match(headers["content-security-policy"], /connect-src 'self'/);
  }
  await expect(page.locator(".tour-viewport")).toHaveAttribute(
    "data-renderer",
    "ready",
    { timeout: 30_000 },
  );
  const canvas = page.locator(".tour-canvas");
  await expect(canvas).toHaveAccessibleName("Велика сала у 3Д");
  await expect(
    page.getByRole("link", { name: "Оцените посланике" }),
  ).toHaveAttribute("href", assembly + "#sala-3d");

  const chamber = await canvas.screenshot();
  await canvas.press("ArrowLeft");
  await expect
    .poll(async () => chamber.equals(await canvas.screenshot()))
    .toBe(false);
  await expect
    .poll(async () => {
      const snapshot = await page.evaluate(() =>
        window.testAgentTools.get("snapshot")?.execute({}),
      );
      return JSON.stringify(snapshot ?? []);
    })
    .toContain("Вратите поглед");
  await page.getByRole("button", { name: "Вратите поглед" }).press("Enter");

  await page.getByRole("link", { name: "Централни хол" }).click();
  await expect(canvas).toHaveAccessibleName("Централни хол у 3Д");
  await expect(
    page.getByRole("link", { name: "Централни хол" }),
  ).toHaveAttribute("aria-current", "location");
  await expect(
    page.getByRole("link", { name: "Гласајте у холу" }),
  ).toHaveAttribute("href", assembly + "#centralni-hol");
  const hall = await canvas.screenshot();
  await page.getByRole("link", { name: "Кабинет председника" }).click();
  await expect(canvas).toHaveAccessibleName("Кабинет председника у 3Д");
  await expect(
    page.getByRole("link", { name: "Гласајте у кабинету" }),
  ).toHaveAttribute("href", assembly + "#kabinet-predsednika");
  await expect
    .poll(async () => hall.equals(await canvas.screenshot()))
    .toBe(false);
  await page.goBack();
  await expect(canvas).toHaveAccessibleName("Централни хол у 3Д");

  await page.setViewportSize({ width: 375, height: 700 });
  await page.goto(new URL("/skupstina#kabinet-predsednika", base).href);
  await expect(page.locator(".tour-viewport")).toHaveAttribute(
    "data-renderer",
    "ready",
    { timeout: 30_000 },
  );
  await expect(canvas).toHaveAccessibleName("Кабинет председника у 3Д");
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    375,
  );
  assert.deepEqual([...external], []);
  assert.deepEqual(errors, []);
  console.log(
    "Three rooms, keyboard, mobile deep link and voting isolation verified.",
  );
} finally {
  await browser.close();
}
