import { test, expect } from "@playwright/test";

test("the law reader aligns with the shared page margins", async ({
  page,
  isMobile,
}) => {
  if (!isMobile) await page.setViewportSize({ width: 1920, height: 900 });
  await page.goto("/propisi/ustav-republike-srbije");

  const headerEdges = await page.locator(".site-header").evaluate((header) => {
    const { left, right } = header.getBoundingClientRect();
    const { paddingLeft, paddingRight } = getComputedStyle(header);
    return {
      left: left + parseFloat(paddingLeft),
      right: right - parseFloat(paddingRight),
    };
  });
  const sidebar = await page.locator(".reader-sidebar").boundingBox();
  const reader = await page.locator(".reader-main").boundingBox();
  expect(sidebar!.x).toBeCloseTo(isMobile ? 0 : headerEdges.left);
  if (isMobile) {
    const toolbar = await page.locator(".document-toolbar").boundingBox();
    expect(toolbar!.x).toBe(0);
    expect(toolbar!.width).toBe(page.viewportSize()!.width);
    expect(sidebar!.width).toBe(toolbar!.width);
  }
  expect(reader!.x + reader!.width).toBeCloseTo(headerEdges.right);
});

test("law text and metadata are complete without JavaScript", async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    baseURL,
  });
  const page = await context.newPage();
  await page.goto("/propisi/ustav-republike-srbije");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Устав Републике Србије",
  );
  await expect(page.locator("#clan-1")).toHaveCount(1);
  await expect(page.locator("#clan-206")).toHaveCount(1);
  await expect(
    page.locator('.article-navigation a[href="#clan-3"]'),
  ).toContainText("Владавина права");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://pravonadlanu.com/propisi/ustav-republike-srbije",
  );
  await expect(page.locator('head meta[property="og:url"]')).toHaveAttribute(
    "content",
    "https://pravonadlanu.com/propisi/ustav-republike-srbije",
  );
  await expect(page.locator('head meta[name="description"]')).toHaveAttribute(
    "content",
    /Устав Републике Србије.*98\/2006-3/,
  );
  const shareImage = "https://pravonadlanu.com/share-open-palm.jpg";
  await expect(page.locator('head meta[property="og:image"]')).toHaveAttribute(
    "content",
    shareImage,
  );
  await expect(page.locator('head meta[name="twitter:image"]')).toHaveAttribute(
    "content",
    shareImage,
  );
  await expect(page.locator('head meta[name="twitter:card"]')).toHaveAttribute(
    "content",
    "summary_large_image",
  );
  await expect(page.locator(".source-banner")).toContainText(
    "Датум преузимања не представља правну потврду важења.",
  );
  await context.close();
});

test("the article contents pair each number with its topic and link to its article", async ({
  page,
  isMobile,
}) => {
  await page.goto("/propisi/zakon-o-radu");
  const navigation = page.getByRole("navigation", { name: "Садржај закона" });
  const contents = navigation.locator("details");
  await expect(contents).toHaveJSProperty("open", false);
  const list = navigation.locator("ul");
  if (isMobile) {
    await expect(list).toBeHidden();
    await contents.locator("summary").click();
  } else {
    await expect(list).toBeVisible();
    await expect(list.locator("a").first()).toHaveCSS("font-size", "12px");
    const sidebar = await list.boundingBox();
    const text = await page.locator("#tekst-zakona").boundingBox();
    expect(sidebar!.x + sidebar!.width).toBeLessThan(text!.x);
    expect(
      (await list.locator("li").first().boundingBox())!.height,
    ).toBeLessThan(36);
  }
  const article = navigation.getByRole("link", {
    name: "Члан 3.",
    exact: true,
  });
  await expect(article).toHaveAccessibleDescription(
    "Колективни уговор и правилник о раду",
  );
  await expect(article.locator(".toc-subtitle")).toBeVisible();
  await expect(
    navigation.locator('a[href="#clan-21"] .toc-subtitle'),
  ).toHaveText("Узнемиравање и сексуално узнемиравање");
  if (isMobile) {
    await expect(navigation.locator('label[for="article-number"]')).toHaveCSS(
      "width",
      "1px",
    );
    await expect(article.locator("span").first()).toHaveCSS(
      "font-size",
      "12px",
    );
    await expect(article.locator(".toc-subtitle")).toHaveCSS(
      "font-size",
      "12px",
    );
    const input = navigation.getByRole("textbox", { name: "Иди на члан" });
    expect(
      await input.evaluate(
        (el) => getComputedStyle(el, "::placeholder").fontSize,
      ),
    ).toBe("12px");
    await expect(navigation.locator("#article-jump-help")).toHaveCSS(
      "width",
      "1px",
    );
  }
  if (isMobile) await article.tap();
  else await article.press("Enter");
  await expect(page).toHaveURL(/#clan-3$/);
  await expect(page.locator("#clan-3")).toBeFocused();
  if (isMobile) await expect(list).toBeHidden();
  else await expect(article).toHaveAttribute("aria-current", "location");
  await expect(contents).toHaveJSProperty("open", false);
});

test("article arrows stay legible on hover and keep touch targets", async ({
  page,
  isMobile,
}) => {
  await page.goto("/propisi/zakon-o-radu#clan-15");
  const previous = page.getByRole("link", { name: "Претходни члан" });
  const next = page.getByRole("link", { name: "Следећи члан" });
  for (const arrow of [previous, next]) {
    const size = "28px";
    await expect(arrow).toHaveCSS("width", size);
    await expect(arrow).toHaveCSS("height", size);
    if (isMobile) continue;
    const color = await arrow.evaluate((el) => getComputedStyle(el).color);
    await arrow.hover();
    await arrow.evaluate(async (el) => {
      await Promise.all(
        el.getAnimations().map((animation) => animation.finished),
      );
    });
    await expect(arrow).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(arrow.locator("svg")).toHaveCSS("color", color);
  }
});

test("the highlighted article follows text reflow on desktop", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile);
  await page.goto("/propisi/zakon-o-radu#clan-104");
  const current = page.locator('.article-navigation [aria-current="location"]');
  await expect(current).toHaveAttribute("href", "#clan-104");
  await page.addStyleTag({ content: "html, body { overflow-anchor: none }" });
  await page.setViewportSize({ width: 810, height: 740 });
  await expect(page.locator("#clan-104")).not.toBeInViewport();
  await expect(current).not.toHaveAttribute("href", "#clan-104");
  await expect(current).toBeInViewport();
});

test("catalog opens a standalone reader with copy and print", async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      !message.text().startsWith("Failed to load resource:")
    )
      errors.push(message.text());
  });
  // The generic static server does not implement Next's unrelated catalog
  // prefetch rewrites. Check every reader request independently of those.
  page.on("response", (response) => {
    if (
      response.status() >= 400 &&
      /\/(propisi|zakoni|reader-assets)\//.test(response.url())
    )
      errors.push(`${response.status()} ${response.url()}`);
  });
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/?q=zakon+o+radu&view=list");
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await page
    .locator(".law-list-row")
    .getByRole("link", { name: "Закон о раду", exact: true })
    .click();
  await expect(page).toHaveURL(/\/propisi\/zakon-o-radu$/);
  const navigation = page.getByRole("navigation", { name: "Садржај закона" });
  await expect(navigation).toBeVisible();
  await expect(
    navigation.getByRole("link", { name: "Следећи члан", exact: true }),
  ).toBeVisible();
  expect(
    requests.some((url) =>
      /\/(?:propisi|zakoni)\/.*(?:\.txt(?:\?|$)|_rsc=)/.test(url),
    ),
  ).toBe(false);
  expect(await page.locator('script[src*="/_next/"]').count()).toBe(0);
  await expect(page.locator(".law-examples")).toHaveCount(0);
  await page.getByRole("button", { name: "Копирај линк" }).click();
  await expect(page.locator(".document-actions [role=status]")).toHaveText(
    "Линк је копиран",
  );
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    page.url(),
  );
  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.printed = "yes";
    };
  });
  await page.getByRole("button", { name: "Штампај" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-printed", "yes");
  expect(errors).toEqual([]);
  await page.screenshot({
    path: test.info().outputPath("standalone-law.png"),
    fullPage: false,
  });
});

test("learning redirects preserve query and hash; unknown documents stay 404", async ({
  page,
}) => {
  await page.goto("/zakoni/ustav?from=test#clan-206");
  await expect(page).toHaveURL(
    /\/propisi\/ustav-republike-srbije\?from=test#clan-206$/,
  );
  await expect(page.locator("#clan-206")).toBeInViewport();
  const response = await page.goto("/propisi/nepostojeci-zakon");
  expect(response?.status()).toBe(404);
});
