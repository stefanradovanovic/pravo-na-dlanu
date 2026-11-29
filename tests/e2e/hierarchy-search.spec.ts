import { expect, test, type Locator } from "@playwright/test";

async function expectVisibleOnMap(label: Locator) {
  await expect(label).toBeInViewport({ ratio: 1 });
  await expect
    .poll(() =>
      label.evaluate((node) => {
        const box = node.getBoundingClientRect();
        const plot = node
          .closest(".prosecution-map-plot")!
          .getBoundingClientRect();
        return (
          box.left >= plot.left - 1 &&
          box.right <= plot.right + 1 &&
          box.top >= plot.top - 1 &&
          box.bottom <= plot.bottom + 1
        );
      }),
    )
    .toBe(true);
}

for (const { route, query, name, nis } of [
  {
    route: "sudovi",
    query: "Upravni sud",
    name: "Управни суд",
    nis: "Прекршајни суд у Нишу",
  },
  {
    route: "tuzilastva",
    query: "OJT Cacak",
    name: "Основно јавно тужилаштво у Чачку",
    nis: "Апелационо јавно тужилаштво у Нишу",
  },
]) {
  test(`${route} reveals an exact or unique match and locates a chosen result`, async ({
    page,
    isMobile,
  }) => {
    if (isMobile) await page.setViewportSize({ width: 320, height: 844 });
    await page.emulateMedia({ colorScheme: isMobile ? "dark" : "light" });
    await page.goto(`/institucije/${route}`);
    const map = page.locator(".prosecution-map");
    const search = page.locator(".prosecution-search input");
    const resultList = page.getByRole("region", { name: "Резултати претраге" });
    const point = map.getByRole("link", { name, exact: true });
    const label = point.locator("[data-office]");
    const line = map.locator('use[data-connection="higher"]').first();
    await expect(line).toHaveCSS("stroke-width", "0.8px");
    await expect(label).toHaveCSS(
      "border-top-color",
      await line.evaluate((el) => getComputedStyle(el).stroke),
    );

    await map.getByRole("button", { name: "Цела мрежа" }).click();
    await search.fill(query);
    await expect(point).toHaveAttribute("data-search-match", "true");
    await expectVisibleOnMap(label);
    await expect(search).toBeFocused();
    await expect(map.locator(".prosecution-map-scale")).toHaveText("100%");
    await expect(map.locator("use[data-highlighted]").first()).toHaveCSS(
      "stroke-width",
      "1.5px",
    );
    await search.press("Enter");
    const dialog = page.getByRole("dialog", { name, exact: true });
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(point).toBeFocused();
    await expectVisibleOnMap(label);

    await search.fill("Nis");
    await expect(map.locator("[data-search-match]")).toHaveCount(0);
    await page.getByRole("tab", { name: "Списак" }).click();
    const locate = resultList.getByRole("button", {
      name: `Прикажи на мапи · ${nis}`,
      exact: true,
    });
    await locate.click();
    const chosen = map.getByRole("link", { name: nis, exact: true });
    await expect(chosen).toHaveAttribute("data-search-match", "true");
    await expect(chosen).toBeFocused();
    await expectVisibleOnMap(chosen.locator("[data-office]"));
    await expect(page.getByRole("dialog")).toBeHidden();
    await search.fill("zzzzzz");
    await expect(map.locator("[data-search-match]")).toHaveCount(0);
  });
}
