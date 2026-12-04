import { expect, test } from "@playwright/test";

const site = "https://pravonadlanu.com";
const banner = "Аналитика посета";

test("reports consented page views across navigation and standalone laws", async ({
  page,
  context,
  baseURL,
}) => {
  let tagLoads = 0;
  await context.route("https://www.googletagmanager.com/**", (route) => {
    tagLoads++;
    return route.fulfill({ contentType: "text/javascript", body: "" });
  });
  await context.route(`${site}/**`, async (route) => {
    const url = new URL(route.request().url());
    const response = await route.fetch({
      url: baseURL + url.pathname + url.search,
    });
    await route.fulfill({ response });
  });

  const pageViews = () =>
    page.evaluate(() => {
      const { dataLayer } = window as Window & { dataLayer?: IArguments[] };
      return (dataLayer ?? []).flatMap((event) => {
        const initialPageView =
          event[0] === "config" && event[2].send_page_view !== false;
        const navigationPageView =
          event[0] === "event" && event[1] === "page_view";
        return initialPageView || navigationPageView ? [event[2]] : [];
      });
    });

  await page.goto(`${site}/?q=private#main`);
  const choices = page.getByRole("complementary", { name: banner });
  const settings = page.getByRole("button", { name: "Подешавања аналитике" });
  await expect(settings).toHaveAttribute("aria-expanded", "false");
  await expect(choices).toHaveCount(0);
  expect(await pageViews()).toEqual([]);
  expect(tagLoads).toBe(0);

  await settings.click();
  await expect(choices).toBeVisible();
  await choices.getByRole("button", { name: "Одбиј" }).click();
  await page.reload();
  await expect(choices).toHaveCount(0);
  expect(await pageViews()).toEqual([]);
  expect(tagLoads).toBe(0);

  await settings.press("Enter");
  await expect(choices.getByRole("heading", { name: banner })).toBeFocused();
  await choices.getByRole("button", { name: "Дозволи" }).press("Space");
  await expect(settings).toBeFocused();
  await expect
    .poll(pageViews)
    .toEqual([expect.objectContaining({ page_location: `${site}/` })]);
  await page
    .locator("footer")
    .getByRole("link", { name: /О збирци и изворима/ })
    .click();
  await expect.poll(pageViews).toEqual([
    expect.objectContaining({ page_location: `${site}/` }),
    expect.objectContaining({
      page_location: `${site}/o-projektu`,
      page_referrer: `${site}/`,
      page_title: expect.stringContaining("Обухват, извори и актуелност"),
    }),
  ]);
  expect(tagLoads).toBe(1);

  await page.routeWebSocket(
    `${site.replace("https:", "wss:")}/api/assembly-live`,
    () => {},
  );
  const assembly = "/institucije/skupstina";
  await page.goto(`${site}${assembly}#mapa-poslanika`);
  await expect
    .poll(pageViews)
    .toEqual([expect.objectContaining({ page_location: site + assembly })]);
  await expect.poll(() => tagLoads).toBe(2);

  const law = "/propisi/ustav-republike-srbije";
  await page.goto(`${site}${law}?returnTo=%2Fpretraga%3Fq%3Dprivate#clan-2`);
  await expect
    .poll(pageViews)
    .toEqual([expect.objectContaining({ page_location: site + law })]);
  await expect.poll(() => tagLoads).toBe(3);

  await settings.click();
  await choices.getByRole("button", { name: "Одбиј" }).click();
  await page.reload();
  await expect(choices).toHaveCount(0);
  expect(await pageViews()).toEqual([]);
  expect(tagLoads).toBe(3);
});
