import { expect, test, type Locator } from "@playwright/test";

async function expectDirectlyBelow(element: Locator, above: Locator) {
  await expect
    .poll(async () => {
      const top = await element.evaluate(
        (node) => node.getBoundingClientRect().top,
      );
      const bottom = await above.evaluate(
        (node) => node.getBoundingClientRect().bottom,
      );
      return Math.abs(top - bottom);
    })
    .toBeLessThan(2);
}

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
    page.getByRole("heading", { name: "Самостална Србија" }),
  ).toBeAttached();
  await expect(page.locator(".elections-archive-layout")).toHaveCSS(
    "display",
    "grid",
  );

  const search = page.getByRole("searchbox", { name: "Пронађи изборе" });
  await search.fill("Vucic 2022");
  await expect(
    page.getByRole("status").filter({ hasText: "Пронађени записи: 1" }),
  ).toBeVisible();
  await expect(page.locator("#skupstina-2022")).toBeVisible();
  const types = page.getByRole("tablist", { name: "Врста избора" });
  await types.getByRole("tab", { name: "Председнички" }).click();
  await expect(search).toHaveValue("Vucic 2022");
  await expect(
    page.getByRole("status").filter({ hasText: "Пронађени записи: 1" }),
  ).toBeVisible();
  const record = page.locator("#predsednik-2022");
  const sources = record.locator("details");
  await expect(sources).toHaveCount(1);
  await expect(sources).toHaveJSProperty("open", false);
  const sourceToggle = sources.locator("summary");
  await expect(sourceToggle).toHaveAccessibleName(/^Извори/);
  await expect(record.getByRole("cell", { name: "58,59%" })).toBeVisible();
  await expect(sources.getByRole("link", { name: /РИК/ })).toHaveCount(0);
  await sourceToggle.press("Enter");
  await expect(sources.getByRole("link", { name: /РИК/ })).toBeVisible();
  await sourceToggle.press("Enter");
  await expect(record.getByRole("cell", { name: "58,59%" })).toBeVisible();

  await search.fill("nema podatka");
  await page.getByRole("button", { name: "Очисти претрагу" }).click();
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
  await expect(
    types.getByRole("tab", { name: "Председнички", selected: true }),
  ).toBeVisible();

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

test("switches election types along a single keyboard-accessible tab row", async ({
  page,
}, testInfo) => {
  if (testInfo.project.name === "mobile")
    await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/izbori#vrsta-izbora");
  const types = page.getByRole("tablist", { name: "Врста избора" });
  const selected = types.getByRole("tab", { selected: true });
  await expect(types.getByRole("tab")).toHaveText([
    "Парламентарни",
    "Председнички",
    "Локални",
    "Покрајински",
    "Делегатски",
  ]);
  await expect(selected).toHaveAccessibleName("Парламентарни");
  await selected.focus();
  for (const [type, record] of [
    ["Председнички", "predsednik-2022"],
    ["Локални", "beograd-2022"],
    ["Покрајински", "vojvodina-2012"],
    ["Делегатски", "delegatski-izbori-1989"],
  ]) {
    await selected.press("ArrowRight");
    await expect(selected).toHaveAccessibleName(type);
    await expect(selected).toBeFocused();
    await expect(selected).toBeInViewport();
    await expect(
      page.getByRole("tabpanel", { name: type }).locator(`#${record}`),
    ).toBeAttached();
  }
  await expect(page.locator("#beograd-2022")).toHaveCount(0);
  await selected.press("Home");
  await expect(selected).toHaveAccessibleName("Парламентарни");
  await expect(page.locator("#skupstina-2022")).toBeAttached();
  await expect(page.locator("#beograd-2022")).toHaveCount(0);
  await selected.press("End");
  await page
    .getByRole("searchbox", { name: "Пронађи изборе" })
    .fill("безрезултата");
  await page.getByRole("button", { name: "Очисти претрагу" }).click();
  await expect(selected).toHaveAccessibleName("Делегатски");
  await expect(selected).toBeInViewport({ ratio: 1 });
  expect(
    await types
      .getByRole("tab")
      .evaluateAll(
        (tabs) =>
          new Set(tabs.map((tab) => tab.getBoundingClientRect().top)).size,
      ),
  ).toBe(1);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("opens linked records and years in the matching election type", async ({
  page,
}) => {
  await page.goto("/izbori#predsednik-2012");
  const selected = page.getByRole("tab", { selected: true });
  await expect(selected).toHaveText("Председнички");
  await expect(page.locator("#predsednik-2012")).toBeInViewport();
  await page.getByRole("link", { name: /Ко је водио Светоандрејску/ }).click();
  await expect(selected).toHaveText("Парламентарни");
  await page.goBack();
  await expect(selected).toHaveText("Председнички");
  await expect(page.locator("#predsednik-2012")).toBeInViewport();
  await page.goto("/izbori#godina-1982");
  await expect(selected).toHaveText("Делегатски");
  await expect(page.locator("#godina-1982 h4")).toBeInViewport();
});

test("opens a portrait highlight from a filtered timeline and reads its historical source", async ({
  page,
}) => {
  await page.goto("/izbori");
  const types = page.getByRole("tablist", { name: "Врста избора" });
  await types.getByRole("tab", { name: "Председнички" }).click();
  const search = page.getByRole("searchbox", { name: "Пронађи изборе" });
  await search.fill("Danica Grujicic 2012");
  await expect(page.locator("#predsednik-2012")).toBeVisible();
  await expect(page.locator("#sfrj-i-srbija-1963")).toHaveCount(0);
  const highlight = page
    .getByRole("navigation", { name: "Издвојено из хронологије" })
    .getByRole("link", { name: /Прва жена/ });
  await highlight.press("Enter");
  await expect(page).toHaveURL(/#sfrj-i-srbija-1963$/);
  await expect(search).toHaveValue("");
  await expect(types.getByRole("tab", { selected: true })).toHaveAccessibleName(
    "Парламентарни",
  );
  const entry = page.locator("#sfrj-i-srbija-1963");
  await expect(
    entry.getByText("Перка Виторовић", { exact: true }).first(),
  ).toBeInViewport();
  const photo = entry.locator("figure img");
  await expect
    .poll(() =>
      photo.evaluate((element: HTMLImageElement) => element.naturalWidth),
    )
    .toBeGreaterThan(0);
  await expect(
    entry.getByRole("table", { name: /Састав пет већа/ }),
  ).toBeVisible();
  await expect(entry.locator("details")).toHaveJSProperty("open", false);
  await entry.locator("summary").press("Enter");
  await expect(
    entry.getByRole("link", { name: "Перка Виторовић" }),
  ).toHaveAttribute("href", /commons\.wikimedia\.org/);
  await expect(entry.getByRole("link", { name: /CC BY-SA/ })).toHaveAttribute(
    "href",
    /creativecommons\.org/,
  );
});

test("jumps to a year from an expandable period and switches types while reading it", async ({
  page,
}, testInfo) => {
  const mobile = testInfo.project.name === "mobile";
  await page.goto("/izbori#republic");
  const trigger = page.getByRole("button", { name: "Периоди", exact: true });
  if (mobile) await trigger.click();
  const navigation = page.getByRole("navigation", {
    name: "Историјски периоди",
  });
  const period = navigation.locator("details").filter({
    has: page.locator("summary", { hasText: "Самостална Србија" }),
  });
  const toggle = period.locator("summary");
  await expect(period).toHaveJSProperty("open", true);
  await toggle.press("Enter");
  await expect(period).toHaveJSProperty("open", false);
  await toggle.press("Enter");
  await expect(period).toHaveJSProperty("open", true);
  await expect(navigation.locator('a[href^="#godina-"]')).toHaveText(
    await page.locator(".elections-year-label").allTextContents(),
  );
  await expect(period.getByRole("link", { name: "2023." })).toBeVisible();
  await period.getByRole("link", { name: "2012." }).click();
  await expect(page).toHaveURL(/#godina-2012$/);
  if (mobile) {
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator("#godina-2012")).toBeFocused();
  }
  await expect(
    page.getByRole("button", { name: "Назад на врх странице" }),
  ).toHaveCount(0);

  const types = page.getByRole("tablist", { name: "Врста избора" });
  const strip = page.locator("#vrsta-izbora");
  const header = page.locator(".site-header");
  const year2012 = page.locator("#godina-2012");
  await expectDirectlyBelow(strip, header);
  await expectDirectlyBelow(year2012, strip);
  await year2012.evaluate((row) =>
    window.scrollBy(0, Math.min(row.clientHeight / 2, window.innerHeight)),
  );
  await expectDirectlyBelow(strip, header);
  await types.getByRole("tab", { name: "Председнички" }).click();
  await expect(page.locator("#predsednik-2012")).toBeInViewport();
  await expectDirectlyBelow(year2012, strip);
  if (mobile) await trigger.click();
  await expect(period.locator('a[href="#godina-2023"]')).toHaveCount(0);
  if (mobile) {
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await expect(page.locator(".page-index-sheet")).toBeHidden();
  }

  await types.getByRole("tab", { name: "Делегатски" }).click();
  await expect(types.getByRole("tab", { selected: true })).toHaveText(
    "Делегатски",
  );
  await expectDirectlyBelow(page.locator("#godina-1989"), strip);
  if (mobile) await trigger.click();
  await expect(navigation.getByText("Самостална Србија")).toHaveCount(0);
  await expect(navigation.locator('a[aria-current="location"]')).toHaveText(
    "1989.",
  );
});

test("opens a period introduction from full-screen navigation on a small phone", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "mobile");
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/izbori#godina-2012");
  const trigger = page.getByRole("button", { name: "Периоди", exact: true });
  await trigger.tap();
  const drawer = page.getByRole("dialog", { name: "Историјски периоди" });
  await expect(drawer).toHaveAttribute("data-side", "left");
  await expect
    .poll(() => drawer.boundingBox())
    .toEqual({
      x: 0,
      y: 0,
      width: 320,
      height: 640,
    });
  const period = drawer.locator("details").filter({
    has: page.locator("summary", { hasText: "Социјалистичка Југославија" }),
  });
  await period.locator("summary").tap();
  const intro = period.getByRole("link", { name: "Почетак периода" });
  const target = await intro.getAttribute("href");
  await intro.tap();
  await expect(drawer).toBeHidden();
  await expect(page.locator(`${target} h3`)).toBeInViewport();
  await expect(page.locator(target!)).toBeFocused();
  await expect(trigger).toBeInViewport({ ratio: 1 });
  await page.goBack();
  await expect(page).toHaveURL(/#godina-2012$/);
});

test("follows the reading year and opens its period as the timeline scrolls in either direction", async ({
  page,
}, testInfo) => {
  const desktop = testInfo.project.name === "desktop";
  if (desktop) await page.setViewportSize({ width: 1050, height: 580 });
  await page.goto("/izbori#godina-2023");
  const trigger = page.getByRole("button", { name: "Периоди", exact: true });
  const nav = page.getByRole("navigation", { name: "Историјски периоди" });
  const current = nav.locator('a[aria-current="location"]');
  if (!desktop) {
    // The drawer captures the reading position when it opens. Let the
    // fragment reach the sticky controls before opening it.
    await expect
      .poll(() =>
        page.locator("#godina-2023").evaluate((row) => {
          const { top, bottom } = row.getBoundingClientRect();
          const bar = document.getElementById("vrsta-izbora")!;
          const edge = bar.getBoundingClientRect().bottom + 1;
          return top <= edge && edge < bottom;
        }),
      )
      .toBe(true);
    await trigger.click();
  }
  await expect(current).toHaveText("2023.");
  for (const year of [2007, 1963, 2004, 1858]) {
    if (!desktop) {
      await page.getByRole("button", { name: "Затвори", exact: true }).click();
      await expect(nav).toBeHidden();
    }
    await page.locator(`#godina-${year}`).evaluate((row) => {
      const edge = document
        .getElementById("vrsta-izbora")!
        .getBoundingClientRect().bottom;
      window.scrollBy(0, row.getBoundingClientRect().top - edge + 8);
    });
    if (!desktop) {
      await expect(trigger).toBeInViewport({ ratio: 1 });
      await trigger.click();
    }
    await expect(current).toHaveText(`${year}.`);
    await expect(current).toBeInViewport({ ratio: 1 });
    await expect(nav.locator("details[open]")).toHaveCount(1);
    await expect(nav.locator("details[open]")).toContainText(`${year}.`);
    const list = nav.locator("details[open] .page-index-children");
    expect(
      await list.locator("a").evaluateAll((links) => {
        const rows = links.map((link) => link.getBoundingClientRect());
        return rows.every(
          (row, index) =>
            row.left === rows[0].left &&
            (index === 0 || row.top >= rows[index - 1].bottom - 1),
        );
      }),
    ).toBe(true);
    await expect
      .poll(() =>
        current.evaluate((link) => {
          const item = link.getBoundingClientRect();
          const bounds = link.closest("ul")!.getBoundingClientRect();
          return item.top >= bounds.top - 1 && item.bottom <= bounds.bottom + 1;
        }),
      )
      .toBe(true);
    await expect(page).toHaveURL(/#godina-2023$/);
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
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

  test("shows both presidential rounds, their denominators and results without scripting", async ({
    page,
  }) => {
    await page.goto("/izbori#predsednik-2012");
    await expect(
      page.getByRole("tablist", { name: "Врста избора" }),
    ).toHaveCount(0);
    const entry = page.locator("#predsednik-2012");
    await expect(
      page.locator(".elections-record details :is(table, dl, details)"),
    ).toHaveCount(0);
    await expect(entry.locator("details")).toHaveJSProperty("open", false);
    await expect(
      entry
        .getByRole("table", { name: /Други круг/ })
        .getByRole("row", { name: /Томислав Николић/ }),
    ).toContainText("1.552.063");
    const first = entry.getByRole("region", { name: "Резултати првог круга" });
    await expect(first).toBeVisible();
    await expect(first.getByRole("table")).toHaveAccessibleName(
      /Од свих датих гласова/,
    );
    await expect(first.getByRole("row", { name: /Ивица Дачић/ })).toContainText(
      "14,23%",
    );
    await expect(first.getByText("3.908.652", { exact: true })).toBeVisible();
    const period = page
      .getByRole("navigation", { name: "Историјски периоди" })
      .locator("details")
      .filter({
        has: page.locator("summary", { hasText: "После Тита" }),
      });
    await period.locator("summary").press("Space");
    await period.getByRole("link", { name: "1982." }).click();
    await expect(page).toHaveURL(/#godina-1982$/);
    await expect(page.locator("#godina-1982 h4")).toBeInViewport();
    await period.locator("summary").press("Enter");
    await expect(period).toHaveJSProperty("open", false);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  });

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
