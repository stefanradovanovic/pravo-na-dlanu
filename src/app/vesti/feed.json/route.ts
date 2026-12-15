import { timeline } from "@/lib/political-timeline";

export const dynamic = "force-static";

export function GET() {
  return Response.json(timeline);
}
