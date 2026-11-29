import { test, expect } from "@playwright/test";

test("readers can find a party in either script and inspect its public leadership", async ({
  page,
}) => {
  await page.goto("/politicke-stranke");
  const search = page.getByRole("searchbox", { name: "Претрага странака" });
  for (const query of [
    "Срђан Миливојевић",
    "Srđan Milivojević",
    "Srdjan Milivojevic",
  ]) {
    await search.fill(query);
    await expect(page.locator(".party-entry")).toHaveCount(1);
    await expect(
      page.getByRole("heading", { name: "Демократска странка (ДС)" }),
    ).toBeVisible();
  }
  const members = page.getByRole("button", {
    name: "Чланови — Демократска странка",
    exact: true,
  });
  await members.press("Enter");
  await expect(page.getByText("Драгана Ракић", { exact: true })).toBeVisible();
  await members.press("Enter");
  await expect(page.getByText("Драгана Ракић", { exact: true })).toBeHidden();
  await search.fill("xxxxxxxx");
  await expect(
    page.getByText("Нема резултата.", { exact: false }),
  ).toBeVisible();
  await search.fill("");
  await page.getByRole("button", { name: /Прикажи још странака/ }).click();
  await expect(page.locator(".party-entry")).toHaveCount(24);
});

test("both co-presidents have labeled portraits that load", async ({
  page,
}) => {
  await page.goto("/politicke-stranke");
  await page.getByRole("searchbox").fill("Radomir Lazovic");
  const party = page.locator(".party-entry");
  await expect(party).toHaveCount(1);
  for (const name of ["Биљана Ђорђевић", "Радомир Лазовић"]) {
    const portrait = party.getByRole("img", { name, exact: true });
    await portrait.scrollIntoViewIfNeeded();
    await expect(portrait).toBeVisible();
    await expect
      .poll(() =>
        portrait.evaluate((img: HTMLImageElement) => img.naturalWidth),
      )
      .toBeGreaterThan(0);
  }
});

test("historical parties connect a portrait and a source to the election record", async ({
  page,
}) => {
  await page.goto("/politicke-stranke");
  await page
    .getByRole("link", { name: "Историјске странке", exact: true })
    .click();
  const story = page.locator("#narodna-radikalna");
  await expect(story.getByRole("img", { name: "Никола Пашић" })).toBeVisible();
  await expect(
    story.getByRole("link", { name: "Историјски архив Београда" }),
  ).toHaveAttribute("href", /arhiv-beograda/);
  await story.getByRole("link", { name: /Парламентарни избори 1903/ }).click();
  await expect(page.locator("#kraljevina-srbija-1903")).toBeVisible();
});

test("the shared index opens an unlisted party and restores it from its URL", async ({
  page,
}, info) => {
  await page.goto("/politicke-stranke");
  await expect(page.locator(".party-entry")).toHaveCount(12);
  const sections = page.getByRole("navigation", {
    name: "Одељци о политичким странкама",
  });
  await expect(sections.locator('a[aria-current="page"]')).toHaveText(
    "Активне странке",
  );
  const mobile = info.project.name === "mobile";
  if (mobile)
    await page
      .getByRole("button", { name: "Списак странака", exact: true })
      .click();
  const index = page.getByRole("navigation", {
    name: "Списак активних странака",
  });
  const links = index.getByRole("link");
  await expect(links).toHaveCount(129);
  const earlyLink = links.nth(5);
  await earlyLink.click();
  if (mobile)
    await page
      .getByRole("button", { name: "Списак странака", exact: true })
      .click();
  await expect(earlyLink).toHaveAttribute("aria-current", "location");
  const lateLink = links.nth(30);
  const fragment = await lateLink.getAttribute("href");
  if (!fragment) throw new Error("Party index link lacks a fragment");
  await lateLink.click();
  const entry = page.locator(fragment);
  await expect(entry).toBeInViewport();
  await expect(page).toHaveURL((url) => url.hash === fragment);
  if (mobile) await expect(entry).toBeFocused();
  await page.reload();
  await expect(entry).toBeInViewport();
  await sections.getByRole("link", { name: "Историјске странке" }).click();
  await expect(sections.locator('a[aria-current="page"]')).toHaveText(
    "Историјске странке",
  );
  if (mobile)
    await page.getByRole("button", { name: "Кроз време", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Хронологија странака" })
    .getByRole("link", { name: /Самостална радикална/ })
    .click();
  await expect(page.locator("#samostalna-radikalna")).toBeInViewport();
});
