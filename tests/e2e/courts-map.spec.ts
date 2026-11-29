import { expect, test } from "@playwright/test";

const route = "/institucije/sudovi";
const dateInBelgrade = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Belgrade",
}).format();
const fourthBasicCourtInForce = dateInBelgrade >= "2027-03-01";

test("a shared building appears inline and its original opens in a separate tab", async ({
  page,
  context,
}) => {
  await context.route("https://kg.os.sud.rs/**", (route) =>
    route.request().isNavigationRequest()
      ? route.fulfill({ contentType: "text/plain", body: "original photo" })
      : route.fulfill({
          contentType: "image/webp",
          path: "public/institucije/zgrade/mionica.webp",
        }),
  );
  await page.goto(route + "#osnovni-sud-u-kragujevcu");
  const dialog = page.getByRole("dialog");
  const photo = dialog.getByRole("img", { name: /Основни суд у Крагујевцу/u });
  await photo.scrollIntoViewIfNeeded();
  await expect
    .poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  const link = dialog.getByRole("link", {
    name: /Оригинална фотографија/u,
  });
  const href = await link.getAttribute("href");
  expect(new URL(href!).hostname).toMatch(/\.sud\.rs$/);
  const tabPromise = page.waitForEvent("popup");
  await link.click();
  const tab = await tabPromise;
  await expect(tab).toHaveURL(href!);
  await tab.close();
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/#osnovni-sud-u-kragujevcu$/);
});

test("court labels have space between rows and connecting lines clear their text", async ({
  page,
}) => {
  await page.goto(route);
  await page
    .getByRole("button", { name: "Подручја одељења и пренета надлежност" })
    .click();
  const edges = page.locator("use[data-connection]");
  await expect(edges).toHaveCount(fourthBasicCourtInForce ? 294 : 292);
  await page.evaluate(() => document.fonts.ready);
  const geometry = await edges.evaluateAll((lines) => {
    const labels = Array.from(
      document.querySelectorAll("[data-office]"),
      (label) => {
        const rect = label.getBoundingClientRect();
        return { rect, column: Math.round(rect.left + rect.width / 2) };
      },
    ).sort((a, b) => a.column - b.column || a.rect.top - b.rect.top);
    const gaps = labels
      .slice(1)
      .flatMap((label, i) =>
        label.column === labels[i].column
          ? [label.rect.top - labels[i].rect.bottom]
          : [],
      );
    const blocked = lines.filter((line) => {
      const path = document.querySelector<SVGPathElement>(
        line.getAttribute("href")!,
      )!;
      const bounds = line.getBoundingClientRect();
      const candidates = labels.filter(
        ({ rect }) =>
          rect.left < bounds.right &&
          rect.right > bounds.left &&
          rect.top < bounds.bottom &&
          rect.bottom > bounds.top,
      );
      if (!candidates.length) return false;
      const matrix = path.ownerSVGElement!.getScreenCTM()!;
      const length = path.getTotalLength();
      for (let offset = 0; offset < length; offset += 8) {
        const { x, y } = path.getPointAtLength(offset).matrixTransform(matrix);
        if (
          candidates.some(
            ({ rect }) =>
              x > rect.left + 1 &&
              x < rect.right - 1 &&
              y > rect.top + 1 &&
              y < rect.bottom - 1,
          )
        )
          return true;
      }
      return false;
    });
    return {
      rowGap: Math.min(...gaps),
      blocked: blocked.map((line) => line.getAttribute("href")),
    };
  });
  expect(geometry.rowGap).toBeGreaterThanOrEqual(15);
  expect(geometry.blocked).toEqual([]);
});

test("the courts map draws every directory branch and can show territorial connections", async ({
  page,
  isMobile,
}) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/institucije#institucija-sudovi");
  await page.getByRole("link", { name: "Мапа судова Србије" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Мапа судова Србије" }),
  ).toBeVisible();
  const map = page.getByRole("region", { name: "Мапа судова Србије" });
  await expect(map.getByRole("link")).toHaveCount(
    fourthBasicCourtInForce ? 170 : 169,
  );
  const lines = map.locator("use[data-connection]");
  await expect(lines).toHaveCount(fourthBasicCourtInForce ? 236 : 234);
  const layers = map.getByRole("button", {
    name: "Подручја одељења и пренета надлежност",
  });
  await layers.click();
  await expect(layers).toHaveAttribute("aria-pressed", "true");
  await expect(lines).toHaveCount(fourthBasicCourtInForce ? 294 : 292);
  if (isMobile) {
    const buttonBounds = (await layers.boundingBox())!;
    const mapBounds = (await map.boundingBox())!;
    expect(buttonBounds.x + buttonBounds.width).toBeLessThanOrEqual(
      mapBounds.x + mapBounds.width,
    );
  }
  const supreme = map.getByRole("link", { name: "Врховни суд", exact: true });
  await supreme.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("link", { name: "Привредни апелациони суд" }).click();
  await expect(
    dialog.getByRole("link", { name: "Привредни суд у Нишу" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(supreme).toBeFocused();
  await map.getByRole("button", { name: "Цела мрежа" }).click();
  await expect(map.getByRole("button", { name: "Умањи мапу" })).toBeDisabled();
});

test("search, shared profiles, both appeal routes and the list work at narrow widths", async ({
  page,
  isMobile,
}) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(route);
  const search = page
    .getByRole("search", { name: "Претрага судова" })
    .locator("input");
  await search.fill("prvi osnovni beograd");
  await search.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", { name: "Први основни суд у Београду" }),
  ).toBeVisible();
  const visit = dialog.getByRole("region", { name: "Посета и контакт" });
  const mapsLinks = visit.getByRole("link", {
    name: /Отвори на Google мапама/u,
  });
  await expect(mapsLinks).toHaveCount(2);
  await expect(mapsLinks.nth(1)).toHaveAttribute("target", "_blank");
  await expect(visit.getByRole("img")).toBeVisible();
  await expect(
    dialog.getByRole("link", { name: "Виши суд у Београду", exact: true }),
  ).toBeVisible();
  await dialog
    .getByRole("link", { name: "Апелациони суд у Београду", exact: true })
    .click();
  await expect(page).toHaveURL(/#apelacioni-sud-u-beogradu$/);
  await page.reload();
  await expect(
    dialog.getByRole("heading", {
      name: "Апелациони суд у Београду",
      exact: true,
    }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.getByRole("tab", { name: "Списак" }).click();
  await page
    .getByRole("tabpanel", { name: "Списак" })
    .getByRole("link", { name: "Уставни суд", exact: true })
    .click();
  await expect(dialog.getByText(/самосталан уставни орган/u)).toBeVisible();
  if (isMobile)
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
});
