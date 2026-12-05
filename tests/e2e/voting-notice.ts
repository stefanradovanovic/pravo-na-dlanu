import type { Page } from "@playwright/test";
import { assemblyVotingPaused } from "../../convex/ratingContract";

export async function dismissVotingNotice({ page }: { page: Page }) {
  const notice = assemblyVotingPaused
    ? page.getByRole("dialog", { name: "Гласање је привремено обустављено" })
    : page
        .getByRole("dialog", {
          name: /^(Резултати последње сесије|Термин гласања)$/,
        })
        .or(page.getByRole("region", { name: "Резултати последње сесије" }));
  await page.addLocatorHandler(notice, async () => {
    await notice
      .getByRole("button", {
        name: assemblyVotingPaused
          ? "Затвори"
          : /^Затвори (резултате|обавештење)$/,
      })
      .click();
  });
}
