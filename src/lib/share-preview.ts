import { escapeHtml } from "../reader/serialization";
import { siteUrl, siteName } from "./social-metadata";

export type PreviewLaw = {
  title: string;
  articles: Record<string, { label: string; opening: string }>;
};
export type Preview = {
  title: string;
  label: string;
  opening: string;
  link: string;
  canonical: string;
};

export function shareUrl(url: string) {
  const { pathname, hash } = new URL(url);
  return siteUrl(
    pathname.replace(/^\/propisi\//, "/podeli/") + "/" + hash.slice(1),
  );
}

export function previewPage(preview: Preview) {
  const name = escapeHtml(preview.label + " — " + preview.title);
  const description = escapeHtml(preview.opening || preview.title);
  const image = escapeHtml(preview.link + ".png");
  const canonical = escapeHtml(preview.canonical);
  return `<!doctype html><html lang="sr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${name} | ${siteName}</title>
<meta name="robots" content="noindex,follow">
<link rel="canonical" href="${canonical}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="${siteName}">
<meta property="og:url" content="${escapeHtml(preview.link)}">
<meta property="og:title" content="${name}">
<meta property="og:description" content="${description}">
<meta property="og:image" content="${image}">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${name}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${name}"><meta name="twitter:description" content="${description}">
<meta name="twitter:image" content="${image}"></head>
<body><main><h1>${name}</h1><p>${description}</p><a href="${canonical}">Отвори члан</a></main>
<script>location.replace(document.querySelector('main a').getAttribute('href'))</script></body></html>`;
}
