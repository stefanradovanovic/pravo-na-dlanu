export const assemblyVotingPanelPath = "/institucije/skupstina/glasanje";

export type AssemblyVotingPanel =
  | { view: "hall" | "office"; candidate?: string }
  | { view: "rating" | "warning"; deputy: string }
  | { view: "personal" | "rankings" };

export function assemblyVotingPanelHref(
  origin: string,
  target: AssemblyVotingPanel,
) {
  const url = new URL(assemblyVotingPanelPath, origin);
  for (const [key, value] of Object.entries(target)) {
    if (value) url.searchParams.set(key, value);
  }
  return url.href;
}
