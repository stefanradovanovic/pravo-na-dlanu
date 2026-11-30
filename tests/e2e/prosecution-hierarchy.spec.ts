import { expect, test } from "@playwright/test";

const hierarchyPath = "/institucije/tuzilastva";
const cacakOffice = "Основно јавно тужилаштво у Чачку";
const nisOffice = "Апелационо јавно тужилаштво у Нишу";

test("a failed building image preserves the original link and office contact details", async ({
  page,
}) => {
  await page.route("https://nis.apjt.rs/**", (route) => route.abort());
  await page.goto(hierarchyPath + "#apelaciono-nis");
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("link", { name: /Оригинална фотографија/u })
    .scrollIntoViewIfNeeded();
  await expect(
    dialog.getByText("Фотографија тренутно није доступна."),
  ).toBeVisible();
  await expect(
    dialog.getByRole("link", { name: /Оригинална фотографија/u }),
  ).toHaveAttribute("href", /^https:\/\/nis\.apjt\.rs\//);
  await expect(
    dialog.getByRole("link", { name: /Отвори на Google мапама/u }).first(),
  ).toBeVisible();
});

test("the page opens at the top with the supreme office centered inside the map", async ({
  page,
}) => {
  await page.goto(hierarchyPath);
  const root = page.locator('[data-office="vrhovno"]');
  await expect
    .poll(() =>
      root.evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        const plot = element
          .closest(".prosecution-map-plot")!
          .getBoundingClientRect();
        return Math.abs(
          bounds.top + bounds.height / 2 - plot.top - plot.height / 2,
        );
      }),
    )
    .toBeLessThan(2);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
});

test("branches extend outward from both sides of the supreme office", async ({
  page,
}) => {
  await page.goto(hierarchyPath);
  const nodes = page.locator(".prosecution-map-point");
  await expect(nodes).toHaveCount(92);
  for (const side of ["left", "right"]) {
    const branch = nodes.and(page.locator(`[data-side="${side}"]`));
    for (const level of ["appeal", "higher", "basic"]) {
      expect(
        await branch.and(page.locator(`[data-level="${level}"]`)).count(),
      ).toBeGreaterThan(0);
    }
  }
  const root = page.locator('[data-office="vrhovno"]');
  await expect
    .poll(() =>
      root.evaluate((node) => {
        const rect = node.getBoundingClientRect();
        const canvas = node
          .closest(".prosecution-map-canvas")!
          .getBoundingClientRect();
        return Math.abs(rect.x + rect.width / 2 - canvas.x - canvas.width / 2);
      }),
    )
    .toBeLessThan(2);
});

test("zoom scales one hierarchy and keeps every office inside the canvas vertically", async ({
  page,
}) => {
  await page.goto(hierarchyPath);
  const map = page.locator(".prosecution-map-canvas");
  const labels = map.locator(".prosecution-map-label[data-visible]");
  await expect(labels).toHaveCount(92);
  await expect(map.locator(".prosecution-map-edges path")).toHaveCount(91);
  const geometry = () =>
    map.evaluate((canvas) => {
      const bounds = canvas.getBoundingClientRect();
      const labels = Array.from(
        canvas.querySelectorAll<HTMLElement>("[data-office]"),
      );
      return {
        points: labels.map((label) => [
          label.dataset.office,
          label.parentElement!.style.left,
          label.parentElement!.style.top,
          label.offsetWidth,
          label.offsetHeight,
        ]),
        fits: labels.every((label) => {
          const rect = label.getBoundingClientRect();
          return rect.top >= bounds.top && rect.bottom <= bounds.bottom;
        }),
        height: bounds.height,
      };
    });
  await page.evaluate(() => document.fonts.ready);
  await expect(map.getByText("100%")).toBeVisible();
  const initial = await geometry();
  const panel = await page.locator(".prosecution-map").boundingBox();
  const header = await page.locator(".site-header").boundingBox();
  expect(panel!.height + header!.height).toBeLessThanOrEqual(
    page.viewportSize()!.height,
  );
  expect(initial.height).toBeLessThan(page.viewportSize()!.height);
  expect(initial.fits).toBe(false);
  for (const control of [
    "Увећај мапу",
    "Умањи мапу",
    "Умањи мапу",
    "Цела мрежа",
  ]) {
    await map.getByRole("button", { name: control }).click();
    expect((await geometry()).height).toBe(initial.height);
    expect((await geometry()).points).toEqual(initial.points);
  }
  await expect.poll(async () => (await geometry()).fits).toBe(true);
  await expect(map.getByRole("button", { name: "Умањи мапу" })).toBeDisabled();
});

test("vertical wheel input over the map scrolls the page", async ({ page }) => {
  await page.goto(hierarchyPath);
  const canvas = page.locator(".prosecution-map-canvas");
  await canvas.scrollIntoViewIfNeeded();
  const plot = canvas.locator(".prosecution-map-plot");
  await expect
    .poll(() => plot.evaluate((el) => el.scrollTop))
    .toBeGreaterThan(0);
  for (const fit of [false, true]) {
    if (fit) await canvas.getByRole("button", { name: "Цела мрежа" }).click();
    const before = await plot.evaluate((el) => [el.scrollTop, window.scrollY]);
    const box = (await canvas.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const delta = fit ? -120 : 120;
    await page.mouse.wheel(0, delta);
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .not.toBe(before[1]);
    expect(await plot.evaluate((el) => el.scrollTop)).toBe(before[0]);
  }
});

test("vertical panning moves offices with the pointer without a vertical scrollbar", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Mouse dragging is a desktop interaction.");
  await page.goto(hierarchyPath);
  const plot = page.locator(".prosecution-map-plot");
  await plot.scrollIntoViewIfNeeded();
  const offset = () => plot.evaluate((el) => el.scrollTop);
  await expect.poll(offset).toBeGreaterThan(0);
  await expect(plot).toHaveCSS("overflow-y", "hidden");
  const office = page.locator('[data-office="vrhovno"]');
  const officeY = () => office.evaluate((el) => el.getBoundingClientRect().y);
  const initial = await officeY();
  const box = (await plot.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 60, { steps: 6 });
  await expect.poll(officeY).toBeCloseTo(initial + 60, 0);
  await page.mouse.move(x, y, { steps: 6 });
  await page.mouse.up();
  await expect.poll(officeY).toBeCloseTo(initial, 0);
});

test("hover traces an office path and the hand appears only during a drag", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Hover requires a mouse.");
  await page.setViewportSize({ width: 1920, height: 880 });
  await page.goto(hierarchyPath);
  await page.getByRole("button", { name: "Цела мрежа" }).click();
  const label = page.locator("[data-office=osnovno-cacak]");
  const links = page.locator("use[data-highlighted]");
  await label.hover();
  const pathLabels = page.locator(
    ".prosecution-map-point[data-highlighted] .prosecution-map-label",
  );
  const ancestor = page.locator("[data-office=vise-cacak]");
  const unrelated = page.locator("[data-office=vise-nis]");
  const normal = await unrelated.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      background: style.backgroundColor,
      text: style.color,
      border: style.borderTopColor,
    };
  });
  await expect(pathLabels).toHaveCount(4);
  for (const node of [ancestor, label]) {
    await expect(node).toHaveCSS("background-color", normal.background);
    await expect(node).toHaveCSS("color", normal.text);
    await expect(node).not.toHaveCSS("border-top-color", normal.border);
  }
  await expect(links).toHaveCount(3);
  await expect(label).toHaveCSS("cursor", "default");
  const box = (await label.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 - 20, box.y + box.height / 2);
  await expect(label).toHaveCSS("cursor", "grabbing");
  await page.mouse.up();
  await expect(label).toHaveCSS("cursor", "default");
  await expect(page.getByRole("dialog")).toBeHidden();
  const edge = page.locator("#prosecution-edge-osnovno-cacak");
  const [x, y] = await edge.evaluate((element) => {
    const path = element as unknown as SVGPathElement;
    const use = path.parentElement!
      .nextElementSibling as unknown as SVGUseElement;
    const point = path
      .getPointAtLength(path.getTotalLength() * 0.65)
      .matrixTransform(use.getScreenCTM()!);
    return [point.x, point.y];
  });
  await page.mouse.move(x, y);
  await expect(links).toHaveCount(3);
  await page.mouse.move(0, 0);
  await expect(links).toHaveCount(0);
  await expect(pathLabels).toHaveCount(0);
  await expect(ancestor).toHaveCSS("border-top-color", normal.border);
});

test("open the prosecution hierarchy from institutions and select an office on the map", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "The map controls are checked on desktop.");
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/institucije#institucija-javno-tuzilastvo");
  const profile = page.getByRole("article").filter({
    has: page.getByRole("heading", { name: "Јавно тужилаштво", exact: true }),
  });
  await profile.getByRole("link", { name: "Мапа јавних тужилаштава" }).click();
  await expect(page).toHaveURL(/\/institucije\/tuzilastva\/?$/);
  await expect(
    page.getByRole("heading", { name: "Мапа јавних тужилаштава", level: 1 }),
  ).toBeVisible();

  const map = page.getByRole("region", {
    name: "Мапа хијерархије јавних тужилаштава",
  });
  const headerEdges = await page.locator(".site-header").evaluate((header) => {
    const { left, right } = header.getBoundingClientRect();
    const { paddingLeft, paddingRight } = getComputedStyle(header);
    return {
      left: left + parseFloat(paddingLeft),
      right: right - parseFloat(paddingRight),
    };
  });
  const mapBounds = await map.boundingBox();
  expect(mapBounds!.x).toBeCloseTo(headerEdges.left);
  expect(mapBounds!.x + mapBounds!.width).toBeCloseTo(headerEdges.right);
  const supreme = map.locator('[data-office="vrhovno"]');
  await supreme.click();
  await expect(page).toHaveURL(/#vrhovno$/);
  const dialog = page.getByRole("dialog", { name: await supreme.innerText() });
  await expect(dialog).toBeVisible();
  const visit = dialog.getByRole("region", { name: "Посета и контакт" });
  await expect(visit.locator('a[href^="tel:"]')).toBeVisible();
  await expect(
    visit.getByRole("link", { name: /Отвори на Google мапама/u }),
  ).toHaveAttribute("target", "_blank");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(map.locator('a[href="#vrhovno"]')).toBeFocused();

  const zoom = map.getByText(/^\d+%$/);
  await map.getByRole("button", { name: "Цела мрежа" }).click();
  await expect(zoom).not.toHaveText("100%");
  const fitted = await zoom.innerText();
  await map.getByRole("button", { name: "Увећај мапу" }).click();
  await expect(zoom).not.toHaveText(fitted);
  await map.getByRole("button", { name: "Умањи мапу" }).click();
  await expect(zoom).toHaveText(fitted);
});

test("find an office in all supported scripts and reopen its shared URL", async ({
  page,
}) => {
  await page.goto(hierarchyPath);
  const search = page.getByRole("searchbox", { name: "Претрага тужилаштава" });
  const result = page
    .getByRole("region", { name: "Резултати претраге" })
    .getByRole("link", { name: cacakOffice, exact: true });
  for (const query of ["ОЈТ Чачак", "OJT Čačak", "OJT Cacak"]) {
    await search.clear();
    await expect(result).toBeHidden();
    await search.fill(query);
    await expect(result).toBeVisible();
  }
  await result.click();
  await expect(page).toHaveURL(/#osnovno-cacak$/);
  const inspector = page.getByRole("dialog", { name: cacakOffice });
  const selectedHeading = inspector.getByRole("heading", {
    name: cacakOffice,
    exact: true,
    level: 2,
  });
  const selectedRole = inspector.getByText(
    /заступа оптужбу пред основним судом/,
  );
  await expect(selectedHeading).toBeVisible();
  await expect(selectedRole).toBeVisible();

  await page.reload();
  await expect(selectedHeading).toBeVisible();
  await expect(selectedRole).toBeVisible();
});

test("open a shared office and use the list at a narrow width", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "Requires a mobile viewport.");
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto(`${hierarchyPath}#osnovno-cacak`);
  await expect(
    page.getByRole("heading", { name: cacakOffice, exact: true, level: 2 }),
  ).toBeVisible();
  const documentWidth = () =>
    page.evaluate(() => document.documentElement.scrollWidth);
  await expect.poll(documentWidth).toBe(320);

  await page.getByRole("button", { name: "Затвори" }).tap();
  await expect(page.getByRole("dialog")).toBeHidden();
  const list = page.getByRole("tab", { name: "Списак", exact: true });
  await list.tap();
  await expect(list).toHaveAttribute("aria-selected", "true");
  const nis = page.getByRole("tabpanel", { name: "Списак" }).getByRole("link", {
    name: nisOffice,
    exact: true,
  });
  await nis.tap();
  await expect(page).toHaveURL(/#apelaciono-nis$/);
  await expect(
    page.getByRole("heading", { name: nisOffice, exact: true, level: 2 }),
  ).toBeVisible();
  await expect.poll(documentWidth).toBe(320);
});
