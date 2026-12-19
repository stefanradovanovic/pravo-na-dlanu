import { expect, test } from "@playwright/test";

test.use({ javaScriptEnabled: false });

test("the project page links the developer's name to his portfolio", async ({
  page,
}) => {
  await page.goto("/o-projektu");
  const credit = page.getByRole("link", {
    name: "Стефан Радовановић",
    exact: true,
  });
  await expect(credit).toBeVisible();
  await expect(credit).toHaveAttribute("href", "https://stefanradovanovic.com/");
});
