import wasm from "@resvg/resvg-wasm/index_bg.wasm";
import {
  previewPage,
  shareUrl,
  type PreviewLaw,
} from "../../../src/lib/share-preview";
import { shareImage } from "../../../src/lib/share-image";
import { siteUrl } from "../../../src/lib/social-metadata";

type Context = {
  request: Request;
  params: { law: string; article: string };
  env: { ASSETS: { fetch: (request: Request) => Promise<Response> } };
};

async function respond({ request, params, env }: Context) {
  const { law, article } = params;
  const image = article.endsWith(".png");
  const id = image ? article.slice(0, -4) : article;
  const missing = () => new Response("Члан није пронађен.", { status: 404 });
  if (!/^[a-z0-9-]{1,150}$/.test(law) || !/^clan-[0-9][a-z0-9.-]*$/.test(id))
    return missing();
  const asset = (name: string) =>
    env.ASSETS.fetch(
      new Request(new URL("/reader-assets/previews/" + name, request.url)),
    );
  const response = await asset(law + ".json");
  if (
    !response.ok ||
    !response.headers.get("content-type")?.includes("application/json")
  )
    return missing();
  const data = (await response.json()) as PreviewLaw;
  const entry = data.articles[id];
  if (!entry) return missing();
  const canonical = siteUrl("/propisi/" + law + "#" + id);
  const preview = {
    ...entry,
    title: data.title,
    link: shareUrl(canonical),
    canonical,
  };
  const headers = {
    "Content-Type": image ? "image/png" : "text/html; charset=utf-8",
    "Cache-Control": "public, max-age=3600",
    "X-Robots-Tag": "noindex",
  };
  if (request.method === "HEAD") return new Response(null, { headers });
  if (!image) return new Response(previewPage(preview), { headers });
  const fonts = await Promise.all(
    ["cyrillic", "latin"].map(async (subset) => {
      const response = await asset(subset + ".ttf");
      if (!response.ok) throw Error("Missing preview font");
      return new Uint8Array(await response.arrayBuffer());
    }),
  );
  return new Response(new Uint8Array(await shareImage(wasm, fonts, preview)), {
    headers,
  });
}
export const onRequestGet = respond;
export const onRequestHead = respond;
