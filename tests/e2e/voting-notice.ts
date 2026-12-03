import type { Page } from "@playwright/test";
import { assemblyVotingPaused } from "../../convex/ratingContract";

export async function dismissVotingNotice({ page }: { page: Page }) {
  if (!assemblyVotingPaused) return;
  const notice = page.getByRole("dialog", {
    name: "Гласање је привремено обустављено",
  });
  await page.addLocatorHandler(notice, async () => {
    await notice.getByRole("button", { name: "Затвори" }).click();
  });
}
