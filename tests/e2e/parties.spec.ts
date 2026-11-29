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
