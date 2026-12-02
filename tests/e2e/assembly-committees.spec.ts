import { expect, test } from "@playwright/test";

test("committee leadership is visible alongside the published roster", async ({
  page,
}) => {
  await page.goto("/institucije/skupstina/odbori");
  const culture = page.getByRole("article").filter({
    has: page.getByRole("heading", { name: "Одбор за културу и информисање" }),
  });
  const leaders = culture.getByRole("list", { name: "Руководство одбора" });
  const deputy = leaders
    .getByRole("listitem")
    .filter({ hasText: "Мехмети Висар" });
  await expect(deputy).toContainText("заменик председника");
  await expect(deputy.getByRole("link")).toHaveAttribute(
    "href",
    "/institucije/skupstina#poslanik-1625",
  );
  await expect(
    culture.getByRole("link", { name: "Извештај са прве седнице" }),
  ).toHaveAttribute("href", /54157\.43\.html$/);
  await culture.locator("summary").click();
  await expect(
    culture.locator("details li").filter({ hasText: "Мехмети Висар" }),
  ).toContainText("заменик члана");

  const children = page.getByRole("article").filter({
    has: page.getByRole("heading", { name: "Одбор за права детета" }),
  });
  await expect(
    children.getByRole("list", { name: "Руководство одбора" }),
  ).toContainText("председник по функцији");
});
