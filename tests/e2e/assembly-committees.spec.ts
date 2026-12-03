import { expect, test } from "@playwright/test";
import { dismissVotingNotice } from "./voting-notice";

test.beforeEach(dismissVotingNotice);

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
  await expect(deputy.getByRole("link")).not.toHaveAttribute("target");
  const report = culture.getByRole("link", { name: "Извештај са прве седнице" });
  await expect(report).toHaveAttribute("href", /54157\.43\.html$/);
  await expect(report).toHaveAttribute("rel", "noopener noreferrer");
  const address = (await report.getAttribute("href"))!;
  await page.context().route(address, (route) =>
    route.fulfill({ contentType: "text/plain", body: "Извештај" }),
  );
  const [sourceTab] = await Promise.all([
    page.waitForEvent("popup"),
    report.click(),
  ]);
  await expect(sourceTab).toHaveURL(address);
  await expect(page).toHaveURL(/\/institucije\/skupstina\/odbori$/);
  await sourceTab.close();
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
