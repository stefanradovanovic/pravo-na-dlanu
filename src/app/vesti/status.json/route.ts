export const dynamic = "force-static";

// Cloudflare supplies live edition timestamps. Static previews already
// render the bundled feed and have no newer edition to announce.
export function GET() {
  return Response.json({});
}
