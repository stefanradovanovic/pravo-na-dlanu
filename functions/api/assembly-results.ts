import { siteOrigin } from "../../src/lib/social-metadata";
import { verifySnapshot } from "../../src/lib/assembly-signature";
import {
  nextPublication,
  publicationDue,
} from "../../src/lib/assembly-voting-hours";
import {
  assemblyResultsDuration,
  isClosingSnapshot,
  lastWindowSchema,
  snapshotSchema,
} from "../../src/lib/assembly-snapshot";
import { assemblyVotingWeek } from "../../src/lib/assembly-voting-week";

type Env = {
  ASSEMBLY_RESULTS?: {
    get(key: string, options?: { cacheTtl: number }): Promise<string | null>;
    put(
      key: string,
      value: string,
      options?: { expirationTtl: number },
    ): Promise<void>;
  };
  ASSEMBLY_PUBLIC_KEY?: string;
};

function error(status: number) {
  return new Response(null, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function closingKey(term: number, end: number) {
  return term + "/close/" + end;
}

// Only the scheduled publisher contacts Convex. A cache miss never triggers a database read.
export async function onRequest({
  request,
  env,
}: {
  request: Request;
  env: Env;
}) {
  const kv = env.ASSEMBLY_RESULTS;
  if (!kv) return error(503);
  const params = new URL(request.url).searchParams;
  const term = Number(params.get("term")),
    week = Number(params.get("week")),
    period = params.get("period");
  if (
    !Number.isSafeInteger(term) ||
    term <= 0 ||
    !Number.isSafeInteger(week) ||
    week <= 0 ||
    week > 8e15 ||
    assemblyVotingWeek(week).startsAt !== week ||
    !(period === "archive" || period === "current")
  )
    return error(400);
  const key = term + "/" + period + "/" + week;
  const lastWindowKey = term + "/last-window";
  const end = assemblyVotingWeek(week).endsAt;
  const close = params.has("close") ? Number(params.get("close")) : undefined;
  const now = Date.now();
  if (
    close !== undefined &&
    (request.method !== "GET" ||
      period !== "current" ||
      !Number.isSafeInteger(close) ||
      close <= week ||
      close > end ||
      close > now ||
      close + assemblyResultsDuration <= now)
  )
    return error(400);
  if (request.method === "GET") {
    const closing =
      close === undefined
        ? null
        : await kv.get(closingKey(term, close), { cacheTtl: 30 });
    const json = closing ?? (await kv.get(key));
    if (!json) {
      // The new week may have no published standings yet.
      const lastWindow =
        period === "current" ? await kv.get(lastWindowKey) : null;
      if (!lastWindow) return error(404);
      return new Response(lastWindow, {
        status: 404,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Access-Control-Allow-Origin": siteOrigin.origin,
          "Cache-Control": "no-store",
        },
      });
    }
    return new Response(json, {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Access-Control-Allow-Origin": siteOrigin.origin,
        "Cache-Control":
          close !== undefined
            ? "no-store"
            : period === "archive"
              ? "public, max-age=3600"
              : "public, max-age=60",
      },
    });
  }
  if (request.method !== "PUT") return error(405);
  const signature = request.headers.get("X-Assembly-Signature");
  if (!signature || !env.ASSEMBLY_PUBLIC_KEY) return error(403);
  if (Number(request.headers.get("Content-Length")) > 512000) return error(413);
  const body = await request.text();
  if (!(await verifySnapshot(body, signature, env.ASSEMBLY_PUBLIC_KEY)))
    return error(403);
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    return error(400);
  }
  const parsed = snapshotSchema.safeParse(value);
  if (!parsed.success) return error(400);
  const data = parsed.data;
  if (
    Math.abs(Date.now() - data.updatedAt) > 300000 ||
    data.term !== term ||
    data.weekStart !== week ||
    data.archived !== (period === "archive")
  )
    return error(400);
  const json = JSON.stringify(data);
  const sessionEnd = data.votingWindow?.endsAt;
  // A separate key avoids reading the live snapshot cached before closing.
  const storeClosing =
    !data.archived &&
    sessionEnd !== undefined &&
    sessionEnd > week &&
    sessionEnd <= end &&
    isClosingSnapshot(data, sessionEnd) &&
    data.updatedAt < sessionEnd + assemblyResultsDuration;
  await Promise.all([
    kv.put(key, json),
    storeClosing
      ? kv
          .put(closingKey(term, sessionEnd), json, { expirationTtl: 3600 })
          .catch(() => {
            console.error("Assembly closing snapshot cache write failed");
          })
      : undefined,
  ]);
  // Advance only after a completed week has been stored. Retry gaps on the next run.
  const cursor = term + "/next-archive";
  if (data.archived) {
    await kv.put(cursor, String(assemblyVotingWeek(week).endsAt));
    return Response.json({ nextArchive: null });
  }
  if (data.votingWindow) {
    const saved = await kv.get(lastWindowKey);
    const previous = saved
      ? lastWindowSchema.safeParse(JSON.parse(saved))
      : null;
    if (!previous?.success || previous.data.updatedAt < data.updatedAt) {
      await kv.put(
        lastWindowKey,
        JSON.stringify({
          updatedAt: data.updatedAt,
          asOf: data.asOf,
          firstWeek: data.firstWeek,
          votingWindow: data.votingWindow,
        }),
      );
    }
  }
  const next = Number(await kv.get(cursor)) || data.firstWeek;
  // Reuse the closing totals for the archive and prepare an empty Monday.
  // This keeps the week selector available before the first Monday publication.
  if (
    data.closingWeek ??
    (publicationDue(data.updatedAt, data.intervalMinutes) &&
      nextPublication(data.updatedAt, data.intervalMinutes) >= end)
  ) {
    await kv.put(
      term + "/archive/" + week,
      JSON.stringify({
        ...data,
        daily: undefined,
        votingWindow: undefined,
        archived: true,
        profiles: [],
      }),
    );
    await kv.put(
      term + "/current/" + end,
      JSON.stringify({ ...data, weekStart: end, totals: [], profiles: [] }),
    );
    if (next === week) await kv.put(cursor, String(end));
  }
  return Response.json({
    nextArchive: next !== null && next < week ? next : null,
  });
}
