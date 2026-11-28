import type { MetadataRoute } from "next";
import { publicPagePaths } from "@/lib/public-page-paths";
import { getRegistry } from "@/lib/registry";
import { lawPath } from "@/lib/registry-types";
import { siteUrl } from "@/lib/social-metadata";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const paths = [...publicPagePaths, ...getRegistry().records.map(lawPath)];
  return paths.map((pathname) => ({ url: siteUrl(pathname) }));
}
