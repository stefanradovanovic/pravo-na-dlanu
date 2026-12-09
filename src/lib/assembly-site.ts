import { siteUrl } from "./social-metadata";

export const assemblyViewOnly =
  process.env.NEXT_PUBLIC_ASSEMBLY_VIEW_ONLY === "1";
const mainAssemblyPath = "/institucije/skupstina";
export const modelsCatalogPath = "/3d";
export const modelsCatalogHref = siteUrl(modelsCatalogPath);
export const assemblyModelPath = "/modeli/skupstina";
export const assemblyModelHref =
  process.env.NEXT_PUBLIC_ASSEMBLY_MODEL_URL ||
  "https://3d.pravonadlanu.com" + assemblyModelPath;
export const assemblyPath = assemblyViewOnly
  ? assemblyModelPath
  : mainAssemblyPath;

export function mainSiteHref(path: string) {
  return assemblyViewOnly ? siteUrl(path) : path;
}

export function liveAssemblyHref(hash = "") {
  return siteUrl(mainAssemblyPath + hash);
}

export function navigationPath(path: string) {
  return assemblyViewOnly &&
    (path === assemblyPath || path.startsWith(assemblyPath + "/"))
    ? mainAssemblyPath + path.slice(assemblyPath.length)
    : path;
}
