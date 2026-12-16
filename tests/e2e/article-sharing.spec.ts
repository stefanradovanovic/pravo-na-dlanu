import { unzipSync } from "fflate";
import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
const path = "/propisi/zakon-o-radu";
const canonical = "https://pravonadlanu.com" + path + "#clan-51";

test("a long quote opens as numbered images and still copies in full", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "clipboard", { value: undefined }),
  );
  await page.goto(path + "#clan-51");
  await page.locator("#clan-51 button").waitFor();
  // A synthetic passage exercises the layout limit independently of source revisions.
  const long = "Дугачак текст за проверу приказа. ".repeat(50).trim();
  await page.locator("#clan-51 + p").evaluate((el, text) => {
    el.textContent = text;
  }, long);
  await page.locator("#clan-51 button").click();
  const dialog = page.getByRole("dialog");
  const image = dialog.getByRole("img");
  await expect(image).toBeVisible();
  const parts: string[] = [];
  const next = dialog.getByLabel("Следећа слика");
  await expect(next).toBeEnabled();
  for (let i = 1; i <= 10; i++) {
    await expect(dialog.locator("a[download]")).toHaveAttribute(
      "download",
      "clan-51-1-" + i + ".png",
    );
    parts.push((await image.getAttribute("alt"))!);
    if (await next.isDisabled()) break;
    await next.click();
  }
  expect(parts.join(" ")).toBe("„" + long + "“");
  await dialog.getByLabel("Претходна слика").click();
  await dialog.getByText("Припреми све слике").click();
  const zip = page.waitForEvent("download");
  await dialog.getByText("Преузми ZIP").click();
  const files = unzipSync(await readFile(await (await zip).path()));
  expect(Object.keys(files)).toHaveLength(parts.length);
  expect(files["clan-51-1-portrait-01.png"].slice(1, 4)).toEqual(
    new Uint8Array([80, 78, 71]),
  );
  await dialog.getByText("Копирај цитат").click();
  await expect(dialog.getByLabel("Текст за копирање")).toHaveValue(
    "„" +
      long +
      "“\n\nЗакон о раду — Члан 51. · став 1.\n" +
      canonical +
      "-stav-1",
  );
});

test("share the clicked article, switch quotes and download a 4:5 PNG", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "share", { value: undefined }),
  );
  await page.goto(path + "?returnTo=%2F#clan-50");
  const button = page.locator("#clan-51 button");
  await button.focus();
  await button.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Члан 51. · став 1.");
  await expect(
    dialog.getByRole("button", { name: "Подели", exact: true }),
  ).toHaveCount(0);
  await dialog.getByText("Копирај линк").click();
  await expect
    .poll(() =>
      page.evaluate(async () =>
        (await navigator.clipboard.readText()).replaceAll("\r\n", "\n"),
      ),
    )
    .toBe("https://pravonadlanu.com/podeli/zakon-o-radu/clan-51-stav-1");
  await dialog.getByLabel("Изабери став").click();
  await page.getByRole("option", { name: "Став 2", exact: true }).click();
  await dialog.getByText("Копирај цитат").click();
  const second = await page.locator("#clan-51 + p + p").innerText();
  await expect
    .poll(() =>
      page.evaluate(async () =>
        (await navigator.clipboard.readText()).replaceAll("\r\n", "\n"),
      ),
    )
    .toBe(
      "„" +
        second +
        "“\n\nЗакон о раду — Члан 51. · став 2.\n" +
        canonical +
        "-stav-2",
    );
  await dialog.getByLabel("Изабери став").click();
  await page.getByRole("option", { name: "Став 1", exact: true }).click();
  await expect(dialog.locator("img")).toHaveAttribute(
    "alt",
    await page.locator("#clan-51 + p").innerText(),
  );
  const download = page.waitForEvent("download");
  await dialog.getByText("Преузми слику").click();
  const png = await readFile(await (await download).path());
  expect(png.subarray(1, 4).toString()).toBe("PNG");
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1350]);
  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();
  await expect(page).toHaveURL(/#clan-50$/);
  await page.emulateMedia({ media: "print" });
  await expect(button).toBeHidden();
});

test("native sharing defaults to the PNG file", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", {
      value: async (data: ShareData) => {
        document.body.dataset.shared = JSON.stringify([
          data.url,
          data.text,
          data.files?.[0].type,
        ]);
      },
    });
    Object.defineProperty(navigator, "canShare", { value: () => true });
  });
  await page.goto(path + "#clan-51");
  await page.locator("#clan-51 button").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("img")).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Подели", exact: true }),
  ).toHaveCount(0);
  await dialog.getByText("Подели слику").click();
  await expect(page.locator("body")).toHaveAttribute(
    "data-shared",
    JSON.stringify([null, null, "image/png"]),
  );
});

test("share menus stay open below their controls after release", async ({
  page,
  isMobile,
}) => {
  await page.goto(path + "#clan-68");
  await page.locator("#clan-68 button").click();
  const dialog = page.getByRole("dialog");
  const image = dialog.getByRole("img");
  await expect(image).toBeVisible();
  const paragraph = dialog.getByLabel("Изабери став");
  const format = dialog.getByLabel("Формат слике");
  const left = (await paragraph.boundingBox())!;
  const right = (await format.boundingBox())!;
  expect(left.y).toBeCloseTo(right.y);
  expect(left.x + left.width).toBeLessThan(right.x);
  expect(left.y + left.height).toBeLessThan((await image.boundingBox())!.y);
  for (const [trigger, name] of [
    [format, "Story · 9:16"],
    [paragraph, "Став 2"],
  ] as const) {
    if (isMobile) await trigger.tap();
    else await trigger.click({ delay: 400 });
    const list = page.getByRole("listbox");
    await expect(list).toBeVisible();
    const box = (await trigger.boundingBox())!;
    expect((await list.boundingBox())!.y).toBeGreaterThan(box.y + box.height);
    await list.getByRole("option", { name, exact: true }).click();
    await expect(trigger).toHaveText(name);
    await expect(image).toBeVisible();
  }
  await expect(format).toHaveText("Story · 9:16");
  await format.press("Enter");
  await expect(page.getByRole("listbox")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toBeHidden();
  await expect(dialog).toBeVisible();
});

test("one paragraph gets its own quote, link and reader highlight", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(path + "#clan-68");
  await page.locator("#clan-68 button").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Изабери став").click();
  await page.getByRole("option", { name: "Став 2", exact: true }).click();
  const text = await page.locator("#clan-68 + p + p").innerText();
  await expect(dialog.locator("img")).toHaveAttribute("alt", text);
  await dialog.getByText("Копирај линк").click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe("https://pravonadlanu.com/podeli/zakon-o-radu/clan-68-stav-2");
  await page.goto(path + "#clan-68-stav-2");
  await expect(page.locator("[data-shared-passage]")).toHaveText(text);
  await expect(page.locator("[data-shared-passage]")).toBeInViewport();
});

test("selection produces only the selected quote in each format", async ({
  page,
}) => {
  await page.goto(path + "#clan-51");
  await page.locator("#clan-51 button").waitFor();
  await expect(page.locator("#clan-51")).toHaveCSS(
    "background-color",
    "rgba(0, 0, 0, 0)",
  );
  const quote = await page.locator("#clan-51 + p").evaluate((p) => {
    const range = document.createRange();
    range.setStart(p.firstChild!, 0);
    range.setEnd(p.firstChild!, 35);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    return selection.toString().trim();
  });
  const bar = page.getByRole("group", { name: "Означени текст" });
  await expect(bar).toBeVisible();
  const gap = () =>
    bar.evaluate((el) => {
      const selected = window
        .getSelection()!
        .getRangeAt(0)
        .getBoundingClientRect();
      return Math.round(el.getBoundingClientRect().top - selected.bottom);
    });
  await expect.poll(gap).toBeGreaterThanOrEqual(0);
  expect(await gap()).toBeLessThanOrEqual(12);
  await page.evaluate(() => window.scrollBy({ top: -40, behavior: "instant" }));
  await expect.poll(gap).toBeLessThanOrEqual(12);
  expect(await gap()).toBeGreaterThanOrEqual(0);
  await page.getByText("Направи слику").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator("img")).toHaveAttribute("alt", quote);
  for (const [name, height] of [
    ["Square · 1:1", 1080],
    ["Story · 9:16", 1920],
  ] as const) {
    await dialog.getByLabel("Формат слике").click();
    await page.getByRole("option", { name }).click();
    await expect
      .poll(() =>
        dialog
          .locator("img")
          .evaluate((img: HTMLImageElement) => img.naturalHeight),
      )
      .toBe(height);
    await expect(dialog.locator("img")).toHaveAttribute("alt", quote);
  }
});
