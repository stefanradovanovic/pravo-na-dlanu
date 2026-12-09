import { timelineMonths, timelinePath } from "./political-timeline";
import { assemblyModelPath, modelsCatalogPath } from "./assembly-site";
import { assemblyVotingPanelPath } from "./assembly-voting-panel";

export const modelPagePaths = [assemblyModelPath] as const;

export const publicPagePaths = [
  "/",
  modelsCatalogPath,
  "/institucije",
  "/institucije/sudovi",
  "/institucije/lokalne-i-pokrajinske-vlasti",
  "/institucije/lokalna-samouprava",
  "/institucije/pokrajinska-vlast",
  "/institucije/tuzilastva",
  "/institucije/skupstina",
  "/institucije/skupstina/odbori",
  assemblyVotingPanelPath,
  "/institucije/skupstina/rang-lista",
  "/izbori",
  "/izbori/kako-funkcionisu",
  "/izbori/institucije",
  "/vesti",
  ...timelineMonths.slice(1).map(timelinePath),
  "/vesti/stampa",
  "/politicke-stranke",
  "/politicke-stranke/istorijske",
  "/o-projektu",
  "/ucenje",
  "/ucenje/recnik",
] as const;
