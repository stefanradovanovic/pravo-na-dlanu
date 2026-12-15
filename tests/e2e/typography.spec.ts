import { expect, test } from "@playwright/test";
import { load } from "cheerio";

test("editorial roles follow the shared scale at the current viewport", async ({
  page,
}) => {
  await page.goto("/dizajn-sistem#tipografija");
  await page.evaluate(() => document.fonts.ready);
  const compact = await page.evaluate(
    () => matchMedia("(max-width: 760px)").matches,
  );
  const specimens = page.locator("#tipografija .ds-type-specimen");
  const roles = [
    [".ds-display-text", "Literata", compact ? 32 : 44, 500],
    ["h2", "Literata", compact ? 22 : 32, 500],
    ["h3", "Literata", compact ? 18 : 22, 600],
    [".heading-description", "IBM Plex Sans", 18, 400],
    [".ds-reading-text", "Literata", 18, 400],
    [".ds-caption-text", "IBM Plex Sans", 14, 400],
    [".ds-ui-text", "IBM Plex Sans", 16, 400],
  ] as const;
  for (const [selector, family, size, weight] of roles) {
    const sample = specimens.locator(selector);
    await expect(sample).toHaveCSS("font-family", new RegExp(family));
    await expect(sample).toHaveCSS("font-size", `${size}px`);
    await expect(sample).toHaveCSS("font-weight", String(weight));
  }
  await expect(page.locator("main h1")).toHaveCSS(
    "font-size",
    compact ? "32px" : "44px",
  );
  await expect(page.locator("main h1")).toHaveCSS(
    "line-height",
    compact ? "38px" : "51px",
  );
  await expect(page.locator("body")).toHaveJSProperty(
    "scrollWidth",
    page.viewportSize()!.width,
  );
});

test("public pages use the type scale and group headings with descriptions", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const sitemap = await page.request.get("/sitemap.xml");
  expect(sitemap.ok()).toBe(true);
  const $ = load(await sitemap.text(), { xml: true });
  // Law pages share a renderer. Exercise both a short and a long document.
  const publicPagePaths = $("loc")
    .toArray()
    .map((el) => new URL($(el).text()).pathname)
    .filter((path) => !path.startsWith("/propisi/"));
  expect(publicPagePaths).toContain("/institucije/skupstina");
  for (const path of [
    ...publicPagePaths,
    "/dizajn-sistem",
    "/propisi/ustav-republike-srbije",
    "/propisi/zakon-o-radu",
  ]) {
    await test.step(path, async () => {
      const response = await page.goto(path, { waitUntil: "domcontentloaded" });
      expect(response?.ok()).toBe(true);
      await page.evaluate(() => document.fonts.ready);
      const problems = await page.evaluate(() => {
        const issues = new Set<string>();
        const compact = matchMedia("(max-width: 760px)").matches;
        const sizes = compact ? [14, 16, 18, 22, 32] : [14, 16, 18, 22, 32, 44];
        for (const el of document.querySelectorAll<HTMLElement>("body *")) {
          if (el.closest("svg, script, style, nextjs-portal")) continue;
          if (
            !el.matches("input, textarea, select") &&
            !Array.from(el.childNodes).some(
              (n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim(),
            )
          )
            continue;
          if (!el.getClientRects().length) continue;
          const style = getComputedStyle(el);
          if (style.visibility !== "visible" || style.clip !== "auto") continue;
          const label = el.tagName + "." + el.className;
          const size = parseFloat(style.fontSize);
          const validSize = el.matches(".timeline-hour > span")
            ? size === 12
            : sizes.includes(size);
          if (!validSize) issues.add(label + " " + style.fontSize);
          if (!["400", "500", "600"].includes(style.fontWeight))
            issues.add(label + " weight " + style.fontWeight);
          if (
            !/^(?:"?(?:Literata Variable|IBM Plex Sans Variable)"?|Consolas),/.test(
              style.fontFamily,
            )
          )
            issues.add(label + " " + style.fontFamily);
          const line = parseFloat(style.lineHeight);
          if (
            ![1.25, 1.5, 29 / 18, compact ? 38 / 32 : 51 / 44].some(
              (ratio) => Math.abs(line - size * ratio) < 0.1,
            )
          )
            issues.add(label + " leading " + style.lineHeight);
        }
        for (const el of document.querySelectorAll(
          "main :is(h1,h2,h3,h4,h5,h6) + p, .page-heading > h1, .page-heading + *",
        )) {
          const prev = el.previousElementSibling;
          if (
            !prev ||
            el.closest(".complete-legal-text") ||
            !el.getClientRects().length ||
            !prev.getClientRects().length
          )
            continue;
          const gap = Math.round(
            el.getBoundingClientRect().top -
              prev.getBoundingClientRect().bottom,
          );
          const expected = prev.matches(".page-heading")
            ? 24
            : el.matches("h1")
              ? 16
              : 12;
          if (gap !== expected)
            issues.add(el.tagName + "." + el.className + " gap " + gap);
          if (
            el.matches(".heading-description") &&
            getComputedStyle(el).fontSize !== "18px"
          )
            issues.add("Description size");
        }
        if (document.documentElement.scrollWidth > window.innerWidth)
          issues.add("Horizontal overflow");
        return Array.from(issues);
      });
      expect.soft(problems, path).toEqual([]);
    });
  }
});
