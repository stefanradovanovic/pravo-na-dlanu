import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { httpAction, type ActionCtx } from "./_generated/server";
import {
  assemblyRatingAction,
  assemblyRatingPath,
  assemblyVotingPaused,
  isRatingScore,
  type RatingBoardRequest,
  type RatingBoardResponse,
  type RatingRequest,
  type RatingResponse,
} from "./ratingContract";
import { isCurrentDeputy } from "./ratings";
import {
  hallPollControlPath,
  hallVoteAction,
  hallVotePath,
  isPollRoom,
  pollRequestLimit,
  type HallPollCommand,
  type HallVoteResult,
} from "./hallPollContract";

const turnstileVerifyUrl =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const localTestSecret = "1x0000000000000000000000000000000AA";
const localTestToken = "XXXX.DUMMY.TOKEN.XXXX";
const credentialPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function allowedOrigin(request: Request) {
  const origin = request.headers.get("Origin");
  const allowed = process.env.RATINGS_ALLOWED_ORIGINS?.split(",").map((value) =>
    value.trim(),
  );
  return origin && allowed?.includes(origin) ? origin : null;
}

function cors(origin: string) {
  return {
    "Access-Control-Allow-Origin": origin,
    Vary: "Origin",
    "Cache-Control": "no-store",
  };
}

function respond(
  origin: string,
  response: RatingResponse | RatingBoardResponse,
) {
  const statuses = {
    ok: 200,
    cooldown: 429,
    "network-cooldown": 429,
    limited: 429,
    "daily-limit": 429,
    "score-used": 409,
    challenge: 403,
    invalid: 400,
    unavailable: 503,
  };
  if (
    response.status === "cooldown" ||
    response.status === "network-cooldown"
  ) {
    response = {
      ...response,
      remainingMs: Math.max(0, response.nextVoteAt - Date.now()),
    };
  }
  return new Response(JSON.stringify(response), {
    status: statuses[response.status],
    headers: {
      ...cors(origin),
      "Content-Type": "application/json",
      ...(response.status === "daily-limit" && {
        "Retry-After": String(
          Math.max(
            1,
            Math.ceil(
              ((response.retryAt ?? response.allowance.resetsAt) - Date.now()) /
                1000,
            ),
          ),
        ),
      }),
      ...(response.status === "limited" && {
        "Retry-After": String(response.retryAfter),
      }),
      ...(response.status === "network-cooldown" && {
        "Retry-After": String(
          Math.max(1, Math.ceil((response.remainingMs ?? 0) / 1_000)),
        ),
      }),
    },
  });
}

function parseRequest(
  value: unknown,
): RatingRequest | RatingBoardRequest | null {
  if (!value || typeof value !== "object") return null;
  const {
    term,
    memberId,
    credential,
    operation,
    score,
    challenge,
    cooldownFor,
  } = value as Record<string, unknown>;
  if (typeof credential !== "string" || !credentialPattern.test(credential))
    return null;
  if (operation === "board") return { operation, credential };
  if (
    typeof term !== "number" ||
    typeof memberId !== "string" ||
    !isCurrentDeputy(term, memberId)
  )
    return null;
  if (operation === "read") {
    if (
      cooldownFor !== undefined &&
      cooldownFor !== "vote" &&
      cooldownFor !== "warning"
    ) {
      return null;
    }
    return { term, memberId, credential, operation, cooldownFor };
  }
  if (
    operation !== "write" ||
    (score !== null && score !== "warning" && !isRatingScore(score, Date.now()))
  )
    return null;
  if (
    challenge !== undefined &&
    (typeof challenge !== "string" || !challenge || challenge.length > 2048)
  )
    return null;
  return { term, memberId, credential, operation, score, challenge };
}

function hex(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(bytes), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

async function hash(value: string) {
  return hex(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
  );
}

async function ratingNetworkKey(
  ctx: ActionCtx,
  request: Request,
  origin: string,
  secret: string | undefined,
  scope = "assembly-daily-network",
) {
  if (!secret) return undefined;
  const { ip } = await ctx.meta.getRequestMetadata();
  const fixtureNetwork = isLocalTurnstileTest(secret, origin)
    ? request.headers.get("x-assembly-rating-fixture-network")
    : null;
  const network =
    fixtureNetwork && credentialPattern.test(fixtureNetwork)
      ? `fixture:${fixtureNetwork}`
      : ip;
  if (!network) return undefined;

  const encoder = new TextEncoder();
  const signingKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    signingKey,
    encoder.encode(JSON.stringify([scope, network])),
  );
  return hex(signature);
}

function loopback(url: string) {
  return ["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname);
}

function isLocalTurnstileTest(secret: string, origin: string) {
  return (
    secret === localTestSecret &&
    loopback(origin) &&
    loopback(process.env.CONVEX_SITE_URL ?? "https://convex.site")
  );
}

async function verifyChallenge(
  challenge: string,
  origin: string,
  secret: string,
  action = assemblyRatingAction,
) {
  const localTest = isLocalTurnstileTest(secret, origin);
  if (
    secret === localTestSecret &&
    (!localTest || challenge !== localTestToken)
  ) {
    return null;
  }
  const response = await fetch(turnstileVerifyUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ secret, response: challenge }),
  });
  if (!response.ok) throw new Error("Turnstile verification is unavailable.");
  const proof = await response.json();
  if (proof.success !== true) return null;
  if (
    localTest &&
    proof.hostname === "example.com" &&
    proof.action === undefined
  )
    return {};
  if (proof.hostname !== new URL(origin).hostname || proof.action !== action)
    return null;
  return { hash: await hash(challenge) };
}

const http = httpRouter();

http.route({
  path: hallPollControlPath,
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const key = process.env.ASSEMBLY_CONTROL_KEY;
    if (!key || request.headers.get("Authorization") !== "Bearer " + key)
      return new Response(null, { status: 403 });
    if (Number(request.headers.get("Content-Length")) > pollRequestLimit)
      return Response.json({ status: "invalid" }, { status: 400 });
    const body = await request.text();
    const headers = { "Cache-Control": "no-store" };
    if (new TextEncoder().encode(body).byteLength > pollRequestLimit)
      return Response.json({ status: "invalid" }, { status: 400, headers });
    try {
      const input = JSON.parse(body);
      if (!input || typeof input.operation !== "string" ||
        (input.room !== undefined && !isPollRoom(input.room)))
        return Response.json({ status: "invalid" }, { status: 400, headers });
      const { room, ...command } = input;
      if (command.operation === "list")
        return Response.json(await ctx.runQuery(internal.hallPolls.list, { room }), { headers });
      const result = await ctx.runMutation(internal.hallPolls.manage, {
        command: command as HallPollCommand,
        room,
      });
      return Response.json(result.status === "ok" ? result.data : result, {
        status:
          result.status === "ok"
            ? 200
            : result.status === "conflict"
              ? 409
              : 400,
        headers,
      });
    } catch (error) {
      console.error("Hall poll control request failed", error);
      return Response.json({ status: "invalid" }, { status: 400, headers });
    }
  }),
});

http.route({
  path: hallVotePath,
  method: "OPTIONS",
  handler: httpAction(async (_ctx, request) => {
    const origin = allowedOrigin(request);
    if (!origin) return new Response(null, { status: 403 });
    return new Response(null, {
      status: 204,
      headers: {
        ...cors(origin),
        "Access-Control-Allow-Methods": "POST",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Max-Age": "600",
      },
    });
  }),
});

http.route({
  path: hallVotePath,
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const origin = allowedOrigin(request);
    if (!origin) return new Response(null, { status: 403 });
    const resultStatus = {
      ok: 200,
      cooldown: 429,
      challenge: 403,
      limited: 429,
      closed: 409,
      invalid: 400,
      unavailable: 503,
    };
    const reply = (result: HallVoteResult) =>
      Response.json(
        { ...result, serverNow: Date.now() },
        {
          status: resultStatus[result.status],
          headers: cors(origin),
        },
      );
    if (
      request.headers
        .get("Content-Type")
        ?.split(";", 1)[0]
        .trim()
        .toLowerCase() !== "application/json" ||
      Number(request.headers.get("Content-Length")) > 4096
    )
      return reply({ status: "invalid" });
    const input = await request.json().catch(() => null);
    if (
      !input ||
      typeof input.credential !== "string" ||
      (input.room !== undefined && !isPollRoom(input.room)) ||
      !credentialPattern.test(input.credential)
    )
      return reply({ status: "invalid" });
    const cast = input.operation === "cast";
    if (
      (!cast && input.operation !== "status") ||
      (cast &&
        (typeof input.pollId !== "string" ||
          input.pollId.length > 80 ||
          typeof input.optionId !== "string" ||
          !/^[1-8]$/.test(input.optionId) ||
          (input.challenge !== undefined &&
            (typeof input.challenge !== "string" ||
              !input.challenge ||
              input.challenge.length > 2048))))
    )
      return reply({ status: "invalid" });
    try {
      const secret = process.env.TURNSTILE_SECRET_KEY;
      const networkKey = await ratingNetworkKey(
        ctx,
        request,
        origin,
        secret,
        "hall-poll-network",
      );
      if (!networkKey || !secret) return reply({ status: "unavailable" });
      const identity = {
        credentialHash: await hash(input.credential),
        networkKey,
        room: input.room,
      };
      if (!cast)
        return reply({
          status: "ok",
          cooldown: await ctx.runQuery(internal.hallPolls.status, {
            ...identity,
            now: Date.now(),
          }),
        });
      let proof;
      if (input.challenge) {
        if (!(await ctx.runMutation(internal.hallPolls.allowChallenge, {})))
          return reply({ status: "limited" });
        proof = await verifyChallenge(
          input.challenge,
          origin,
          secret,
          hallVoteAction,
        );
        if (!proof) return reply({ status: "challenge" });
      }
      return reply(
        await ctx.runMutation(internal.hallPolls.cast, {
          ...identity,
          pollId: input.pollId,
          optionId: input.optionId,
          ...(proof && { proof }),
        }),
      );
    } catch (error) {
      console.error("Hall vote request failed", error);
      return reply({ status: "unavailable" });
    }
  }),
});

http.route({
  path: "/assembly-control",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const key = process.env.ASSEMBLY_CONTROL_KEY;
    if (!key || request.headers.get("Authorization") !== "Bearer " + key)
      return new Response(null, { status: 403 });
    if (assemblyVotingPaused || process.env.ASSEMBLY_WRITES_ENABLED !== "true")
      return new Response(null, { status: 503 });
    const {
      operation,
      on,
      start,
      end,
      paused,
      revision,
      vote,
      warning,
      limit,
      windowId,
      publicationInterval,
      refreshMinutes,
    } = await request.json();
    if (operation === "publish") {
      const publishedAt = await ctx.runAction(
        internal.ratings.publishSnapshot,
        { manual: true },
      );
      return Response.json({ publishedAt });
    }
    if (operation === "limits") {
      const siteUsage = await ctx.runMutation(internal.ratings.changeLimits, {
        vote,
        warning,
        revision,
      });
      return Response.json({ revision, siteUsage });
    }
    if (operation === "site-limit")
      return Response.json(
        await ctx.runMutation(internal.ratings.changeSiteLimit, {
          limit,
          revision,
          windowId,
        }),
      );
    const { siteUsage, ...schedule } = await ctx.runMutation(
      internal.ratings.changeSchedule,
      {
        start,
        end,
        on,
        paused,
        revision,
        publicationInterval,
        refreshMinutes,
      },
    );
    return Response.json(
      operation === "schedule" ? { ...schedule, siteUsage } : schedule,
      { headers: { "Cache-Control": "no-store" } },
    );
  }),
});

http.route({
  path: assemblyRatingPath,
  method: "OPTIONS",
  handler: httpAction(async (_ctx, request) => {
    const origin = allowedOrigin(request);
    if (!origin) return new Response(null, { status: 403 });
    return new Response(null, {
      status: 204,
      headers: {
        ...cors(origin),
        "Access-Control-Allow-Methods": "POST",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Max-Age": "600",
      },
    });
  }),
});

http.route({
  path: assemblyRatingPath,
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const origin = allowedOrigin(request);
    if (!origin) return new Response(null, { status: 403 });
    const contentType = request.headers
      .get("Content-Type")
      ?.split(";", 1)[0]
      .trim()
      .toLowerCase();
    if (
      contentType !== "application/json" ||
      Number(request.headers.get("Content-Length")) > 4096
    ) {
      return respond(origin, { status: "invalid" });
    }
    const input = parseRequest(await request.json().catch(() => null));
    if (!input) return respond(origin, { status: "invalid" });
    if (
      input.operation === "write" &&
      (assemblyVotingPaused || process.env.ASSEMBLY_WRITES_ENABLED !== "true")
    ) {
      return respond(origin, { status: "unavailable" });
    }

    try {
      const credentialHash = await hash(input.credential);
      if (input.operation === "board") {
        const now = Date.now();
        const board = await ctx.runQuery(internal.ratings.privateRatingBoard, {
          credentialHash,
          now,
        });
        return respond(origin, { status: "ok", now, ...board });
      }
      const secret = process.env.TURNSTILE_SECRET_KEY;
      const target = {
        term: input.term,
        memberId: input.memberId,
        credentialHash,
      };
      const networkKey = await ratingNetworkKey(ctx, request, origin, secret);
      if (!networkKey) return respond(origin, { status: "unavailable" });
      if (input.operation === "read") {
        const { rating, cooldown, allowance } = await ctx.runQuery(
          internal.ratings.privateRating,
          {
            ...target,
            now: Date.now(),
            cooldownFor: input.cooldownFor,
            networkKey,
          },
        );
        return respond(origin, {
          status: "ok",
          rating,
          allowance,
          ...(input.cooldownFor && { cooldown }),
        });
      }

      let verifiedChallenge;
      if (input.challenge && input.score !== null) {
        const limit = await ctx.runMutation(
          internal.ratings.allowGuestCheck,
          {},
        );
        if (!limit.ok)
          return respond(origin, {
            status: "limited",
            retryAfter: Math.ceil(limit.retryAfter / 1000),
          });
        if (!secret) throw new Error("Turnstile is not configured.");
        verifiedChallenge = await verifyChallenge(
          input.challenge,
          origin,
          secret,
        );
        if (!verifiedChallenge) return respond(origin, { status: "challenge" });
      }

      const result = await ctx.runMutation(internal.ratings.saveRating, {
        ...target,
        score: input.score,
        verifiedChallenge,
        networkKey,
      });
      return respond(origin, result);
    } catch (error) {
      console.error("Assembly rating request failed", error);
      return respond(origin, { status: "unavailable" });
    }
  }),
});

export default http;
