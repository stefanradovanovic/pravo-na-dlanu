import { expect, test } from "@playwright/test";

test("opens the election archive, filters records, compares results and reads the guide", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  if (testInfo.project.name === "mobile") {
    await page.getByRole("button", { name: "Мени", exact: true }).click();
  }
  await page.getByRole("link", { name: "Избори", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Избори кроз време" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "После Тита" }),
  ).toBeAttached();
  await expect(page.locator(".elections-archive-layout")).toHaveCSS(
    "display",
    "grid",
  );

  const search = page.getByRole("searchbox", { name: "Пронађи изборе" });
  await search.fill("Vucic 2022");
  await expect(
    page.getByRole("status").filter({ hasText: "Пронађени записи: 2" }),
  ).toBeVisible();
  await page.getByRole("combobox", { name: "Врста избора" }).press("Enter");
  await page.getByRole("option", { name: "Председнички" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Пронађени записи: 1" }),
  ).toBeVisible();
  const record = page.locator("#predsednik-2022");
  await record.locator("summary").press("Enter");
  await expect(record.getByRole("cell", { name: "58,59%" })).toBeVisible();
  await expect(record.getByRole("link", { name: /РИК/ })).toBeVisible();

  await search.fill("nema podatka");
  await page.getByRole("button", { name: "Прикажи све изборе" }).click();
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();

  await page.getByText("Упореди два избора", { exact: true }).click();
  const second = page.getByRole("combobox", { name: "Други избори" });
  await second.click();
  await expect(page.getByRole("option", { name: /2026/ })).toHaveCount(0);
  await page.getByRole("option", { name: /1990/ }).click();
  const comparison = page
    .getByText("Упореди два избора", { exact: true })
    .locator("..");
  await expect(comparison.getByText(/140 од 250 мандата/)).toBeVisible();
  await expect(comparison.getByText(/194 од 250 мандата/)).toBeVisible();

  await page.getByRole("link", { name: "Како функционишу избори?" }).click();
  await expect(
    page.getByRole("heading", { name: "Од листића до мандата" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Пребројавање" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Расподела мандата" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Погледај пример из 2026." }).click();
  await expect(page).toHaveURL(/\/izbori#skupstina-2026$/);
  await expect(page.locator("#skupstina-2026")).toBeInViewport();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth));
});

test("reads the expanded guide and the election institutions from the section navigation", async ({
  page,
}) => {
  await page.goto("/izbori");
  const navigation = page.getByRole("navigation", {
    name: "Одељци о изборима",
  });
  await navigation
    .getByRole("link", { name: "Како функционишу избори?" })
    .click();
  await expect(
    navigation.getByRole("link", { name: "Како функционишу избори?" }),
  ).toHaveAttribute("aria-current", "page");
  await expect(
    page.getByRole("heading", { name: "Бирачки списак" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Заштита изборног права" }),
  ).toBeVisible();

  await page.getByText("Пример расподеле три мандата", { exact: true }).click();
  await expect(page.getByText(/Листа А добија два места/)).toBeVisible();

  await navigation.getByRole("link", { name: "Изборне институције" }).click();
  await expect(page).toHaveURL(/\/izbori\/institucije$/);
  await expect(
    navigation.getByRole("link", { name: "Изборне институције" }),
  ).toHaveAttribute("aria-current", "page");
  await expect(
    page.getByRole("heading", { name: "Републичка изборна комисија (РИК)" }),
  ).toBeVisible();
  await expect(
    page.getByText("Владимир Димитријевић", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Марко Јанковић", { exact: true })).toBeVisible();

  await page
    .getByText("Чланови и заменици чланова", { exact: true })
    .press("Enter");
  const roster = page.getByRole("table", {
    name: "Чланови сталног састава РИК-а",
  });
  await expect(roster.getByRole("row")).toHaveCount(17);
  await expect(
    roster.getByRole("rowheader", { name: "Зоран Лукић" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "РИК · Званични састав комисије" }),
  ).toHaveAttribute("href", /rik\.parlament\.gov\.rs/);
  await expect(
    page.getByRole("heading", { name: "Покрајинска изборна комисија (ПИК)" }),
  ).toBeVisible();

  const directory = page.getByRole("navigation", {
    name: "Списак изборних институција",
  });
  await directory.getByRole("link", { name: "Судска заштита" }).click();
  await expect(page).toHaveURL(/#sudska-zastita$/);
  await page
    .getByRole("link", { name: "Када бирач може да поднесе захтев?" })
    .click();
  await expect(page).toHaveURL(/kako-funkcionisu#zastita-izbornog-prava$/);
  await expect(
    page.getByRole("heading", { name: "Заштита изборног права" }),
  ).toBeInViewport();
});

test.describe("election pages without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("keeps the RIK roster readable on narrow and intermediate widths", async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({
      width: testInfo.project.name === "mobile" ? 320 : 901,
      height: 900,
    });
    await page.goto("/izbori/institucije");
    await page.getByText("Чланови и заменици чланова", { exact: true }).click();
    await expect(
      page.getByRole("table", { name: "Чланови сталног састава РИК-а" }),
    ).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth));
  });
});
