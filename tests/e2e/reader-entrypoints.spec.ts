import { test, expect } from "@playwright/test";

test("map opens a standalone document and returns to its category", async ({
  page,
}) => {
  await page.goto("/?view=map");
  await page.locator(".registry-node.category").first().click();
  const categoryUrl = page.url();
  await page.locator(".registry-node.law").first().click();
  await expect(page).toHaveURL(/\/propisi\//);
  await expect(page.locator("[data-reader-control]").first()).toBeAttached();
  await page.getByRole("link", { name: "Назад на резултате" }).click();
  await expect(page).toHaveURL(categoryUrl);
});

test("the Gazette transcription opens at article seven", async ({ page }) => {
  await page.goto("/propisi/1df8926b-40ee-49bf-920d-aa56adf7b21c#clan-7");
  await expect(page.locator("#clan-7")).toBeInViewport();
  await expect(page.locator("#clan-11")).toHaveCount(1);
});
