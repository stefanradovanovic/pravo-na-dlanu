import { expect, test } from "@playwright/test";
import { mapNavigation } from "../../src/components/site-navigation";

for (const { href, label } of mapNavigation) {
  test(`${label} uses the shared map and list controls`, async ({ page }) => {
    await page.goto(href);
    const main = page.getByRole("main");
    const mapTab = main.getByRole("tab", { name: "Мапа", exact: true });
    const listTab = main.getByRole("tab", { name: "Списак", exact: true });
    const toolbar = main.getByRole("group", { name: "Контроле мапе" });

    await expect(main.getByRole("searchbox")).toBeVisible();
    await expect(mapTab).toHaveAttribute("aria-selected", "true");
    await expect(toolbar.getByText("100%", { exact: true })).toBeVisible();
    await toolbar.getByRole("button", { name: "Увећај мапу" }).click();
    await expect(toolbar.getByText("145%", { exact: true })).toBeVisible();
    await toolbar.getByRole("button", { name: "Цела мрежа" }).click();

    await listTab.click();
    await expect(toolbar).toBeHidden();
    await main.getByRole("tabpanel").getByRole("link").first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.press("Escape");
    await expect(dialog).toBeHidden();
    await mapTab.click();
    await expect(toolbar).toBeVisible();
  });
}
