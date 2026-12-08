import { readPublicFeed } from "../public-feed";

export function onRequest({ request }: { request: Request }) {
  return readPublicFeed(request, "/law-titles.json");
}
