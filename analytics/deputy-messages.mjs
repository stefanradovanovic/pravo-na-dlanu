import directory from "../content/assembly-directory.json";
import { votingDay } from "../src/lib/assembly-voting-week.ts";
import { assemblyChatNicknamePattern } from "../src/lib/assembly-chat.ts";
import {
  deputyMessageDailyLimit,
  deputyMessageGuestNickname,
  deputyMessageMaxLength,
  deputyMessageOrigin,
} from "../src/lib/deputy-messages.ts";

const memberIds = new Set(directory.members.map(({ id }) => id));
const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const localOrigin = /^http:\/\/127\.0\.0\.1:\d+$/;
const assemblyOrigins = new Set([
  deputyMessageOrigin,
  "https://www.pravonadlanu.com",
  "https://3d.pravonadlanu.com",
]);
const requestLimit = 32_768;
const previewPrefix = "deputy-message-preview:";
const livePrefix = "deputy-message:";
const inboxPageSize = 25;
const inboxIndexBatchSize = 100;
const inboxCursorPattern = /^\d{16}:[a-z0-9-]{1,64}:\d{1,16}:[a-z0-9-]{1,36}$/;
const publicCursorPattern = /^\d{16}:[a-f0-9-]{36}$/;

function inboxPrefix(prefix, memberId) {
  return memberId === null
    ? prefix + "inbox-recent:"
    : `${prefix}inbox:${memberId}:`;
}

function inboxOrderKey(historyPrefix, historyKey, sentAt) {
  const timestamp = String(sentAt).padStart(16, "0");
  return `${timestamp}:${historyKey.slice(historyPrefix.length)}`;
}

// Public cursors must never contain the browser hash used by the owner inbox.
function indexPublicMessage(kv, prefix, memberId, historyKey, sentAt) {
  const idKey = prefix + "public-id:" + historyKey;
  const existing = kv.get(idKey);
  if (existing) return existing;
  const id = crypto.randomUUID();
  kv.put(idKey, id);
  kv.put(`${prefix}public:${memberId}:${String(sentAt).padStart(16, "0")}:${id}`, historyKey);
  return id;
}

function indexInboxBatch(kv, prefix, index) {
  const progressKey = prefix + index + "-index";
  const progress = kv.get(progressKey);
  if (progress === true) return false;

  const historyPrefix = prefix + "history:";
  const rows = kv.list({
    prefix: historyPrefix,
    ...(progress && { startAfter: progress }),
    limit: inboxIndexBatchSize + 1,
  });
  let last;
  let count = 0;
  for (const [key, message] of rows) {
    if (count === inboxIndexBatchSize) {
      kv.put(progressKey, last);
      return true;
    }
    const [, memberId] = key.slice(historyPrefix.length).split(":");
    if (index === "public") {
      indexPublicMessage(kv, prefix, memberId, key, message.sentAt);
    } else {
      const indexKey =
        inboxPrefix(prefix, index === "inbox-recent" ? null : memberId) +
        inboxOrderKey(historyPrefix, key, message.sentAt);
      if (!kv.get(indexKey)) kv.put(indexKey, key);
    }
    last = key;
    count++;
  }
  kv.put(progressKey, true);
  return false;
}

export function deputyInboxQuery(searchParams) {
  const memberId = searchParams.get("deputy");
  const before = searchParams.get("before");
  if (
    (memberId !== null && !memberIds.has(memberId)) ||
    (before !== null && !inboxCursorPattern.test(before))
  )
    return null;
  return { memberId, before };
}

function inboxPage(kv, prefix, before) {
  const entries = Array.from(kv.list({
    prefix,
    ...(before && { end: prefix + before }),
    reverse: true,
    limit: inboxPageSize + 1,
  }));
  const page = entries.slice(0, inboxPageSize);
  const next = entries.length > inboxPageSize ? page.at(-1)[0].slice(prefix.length) : null;
  return { page, next };
}

export function listDeputyInbox(storage, { memberId, before }, local) {
  const prefix = local ? previewPrefix : livePrefix;
  return storage.transactionSync(() => {
    const { kv } = storage;
    const indexing = indexInboxBatch(
      kv, prefix, memberId === null ? "inbox-recent" : "inbox",
    );
    const { page, next } = inboxPage(kv, inboxPrefix(prefix, memberId), before);
    return {
      messages: page.map(([, historyKey]) => {
        const message = kv.get(historyKey);
        if (memberId !== null) return message;
        const [, recipient] = historyKey
          .slice((prefix + "history:").length)
          .split(":");
        return { ...message, memberId: recipient };
      }),
      next,
      indexing,
    };
  });
}

function publicMessage(id, { nickname, text, sentAt }) {
  return { id, nickname, text, sentAt };
}

function publicHistory(kv, prefix, memberId, before) {
  if (indexInboxBatch(kv, prefix, "public"))
    return { indexing: true, messages: [] };
  const { page, next } = inboxPage(kv, `${prefix}public:${memberId}:`, before);
  return {
    next,
    messages: page.reverse().map(([key, historyKey]) =>
      publicMessage(key.slice(key.lastIndexOf(":") + 1), kv.get(historyKey)),
    ),
  };
}

function initializePreviewTotals(kv, historyPrefix, totalPrefix) {
  const initialized = totalPrefix + "initialized";
  if (kv.get(initialized)) return;

  const totals = new Map();
  for (const [key] of kv.list({ prefix: historyPrefix })) {
    const [, memberId] = key.slice(historyPrefix.length).split(":");
    totals.set(memberId, (totals.get(memberId) ?? 0) + 1);
  }
  for (const [memberId, total] of totals) kv.put(totalPrefix + memberId, total);
  kv.put(initialized, true);
}

async function digest(value) {
  const bytes = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

async function readRequestBody(request) {
  if (Number(request.headers.get("Content-Length")) > requestLimit) return null;
  if (!request.body) return "";
  const decoder = new TextDecoder();
  const reader = request.body.getReader();
  let bytes = 0;
  let body = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return body + decoder.decode();
      bytes += value.byteLength;
      if (bytes > requestLimit) {
        await reader.cancel();
        return null;
      }
      body += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

export async function deputyMessageRoute(request, env) {
  const origin = request.headers.get("Origin");
  const url = new URL(request.url);
  const local = env.LOCAL_PREVIEW === "1";
  const allowed = local
    ? url.hostname === "127.0.0.1" && localOrigin.test(origin ?? "")
    : url.origin === deputyMessageOrigin && assemblyOrigins.has(origin);
  if (!allowed) return new Response(null, { status: 404 });

  const headers = {
    "Access-Control-Allow-Origin": origin,
    "Cache-Control": "no-store",
    Vary: "Origin",
  };
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        ...headers,
        "Access-Control-Allow-Methods": "POST",
        "Access-Control-Allow-Headers": "Content-Type",
      },
    });
  }
  if (request.method !== "POST")
    return new Response(null, {
      status: 405,
      headers: { ...headers, Allow: "POST" },
    });
  if (request.headers.get("Content-Type") !== "application/json")
    return new Response(null, { status: 415, headers });
  const ip = request.headers.get("CF-Connecting-IP") ?? (local ? "loopback" : "");
  if (!ip) return new Response(null, { status: 403, headers });
  let input;
  try {
    const body = await readRequestBody(request);
    if (body === null) return new Response(null, { status: 413, headers });
    input = JSON.parse(body);
  } catch {
    return new Response(null, { status: 400, headers });
  }
  const readAllowance = input?.operation === "allowance";
  const readHistory = input?.operation === "history";
  const anonymous = readHistory && input.credential === undefined;
  if (!anonymous && (typeof input?.credential !== "string" || !uuid.test(input.credential)))
    return new Response(null, { status: 400, headers });
  if (readHistory && input.before !== undefined &&
      (typeof input.before !== "string" || !publicCursorPattern.test(input.before)))
    return new Response(null, { status: 400, headers });
  if (
    (!readAllowance || input.memberId !== undefined) &&
    (input.term !== directory.term || !memberIds.has(input.memberId))
  )
    return new Response(null, { status: 400, headers });
  if (
    !readAllowance &&
    !readHistory &&
    (input.operation !== undefined ||
      typeof input.message !== "string" ||
      !input.message.trim() ||
      input.message.length > deputyMessageMaxLength ||
      typeof input.requestId !== "string" ||
      !uuid.test(input.requestId))
  )
    return new Response(null, { status: 400, headers });

  const [browser, network] = anonymous ? [] : await Promise.all([
    digest(input.credential),
    digest(ip),
  ]);
  const nickname =
    typeof input.nickname === "string"
      ? input.nickname.trim().normalize("NFKC")
      : "";
  const result = await env.ROOM.getByName("site").recordDeputyMessage({
    browser,
    network,
    memberId: input.memberId,
    readAllowance,
    ...(readHistory && { before: input.before }),
    ...(readAllowance || readHistory
      ? {}
      : {
          requestId: input.requestId,
          message: input.message.trim(),
          nickname: assemblyChatNicknamePattern.test(nickname)
            ? nickname
            : deputyMessageGuestNickname,
        }),
  });
  const httpStatus = {
    allowance: 200,
    history: 200,
    accepted: 200,
    "already-contacted": 429,
    "daily-limit": 429,
    unavailable: 503,
  }[result.status];
  return Response.json(result, { status: httpStatus, headers });
}

export function recordDeputyMessage(storage, now, submission, local) {
  const {
    browser,
    network,
    memberId,
    readAllowance,
    requestId,
    message,
    nickname,
  } = submission;
  const prefix = local ? previewPrefix : livePrefix;
  const historyPrefix = prefix + "history:";
  const totalPrefix = prefix + "total:";
  const { startsAt: day, endsAt: resetsAt } = votingDay(now);
  const keys = [`${prefix}browser:${browser}`, `${prefix}network:${network}`];

  return storage.transactionSync(() => {
    const { kv } = storage;
    if (kv.get("deputyMessagesEnabled") === false)
      return { status: "unavailable" };
    if (local) initializePreviewTotals(kv, historyPrefix, totalPrefix);
    const totalKey = totalPrefix + memberId;
    const total = kv.get(totalKey) ?? 0;
    const history = () => ({
      status: "history",
      total,
      ...publicHistory(kv, prefix, memberId, submission.before),
    });
    if (!browser) return history();
    const [browserEntries, networkEntries] = keys.map((key) => {
      const record = kv.get(key);
      return record?.day === day ? record.entries : [];
    });
    const remaining =
      deputyMessageDailyLimit -
      Math.max(browserEntries.length, networkEntries.length);
    if (memberId === undefined)
      return { status: "allowance", remaining, resetsAt };
    const contactedToday = [...browserEntries, ...networkEntries].some(
      (entry) => entry.memberId === memberId,
    );
    const counts = { remaining, resetsAt, total, contactedToday };
    if (readAllowance) return { status: "allowance", ...counts };
    if (message === undefined) return { ...history(), ...counts };
    const memberHistory = `${historyPrefix}${browser}:${memberId}:`;
    const historyKey = memberHistory + requestId;
    const previousKey = local && !kv.get(historyKey) ? memberHistory + day : historyKey;
    const previous = kv.get(previousKey);
    if (previous?.id === requestId) {
      const id = indexPublicMessage(kv, prefix, memberId, previousKey, previous.sentAt);
      return { status: "accepted", ...counts, message: publicMessage(id, previous) };
    }
    if (contactedToday) return { status: "already-contacted", ...counts };
    if (remaining <= 0) return { status: "daily-limit", ...counts };

    const entry = { memberId, requestId };
    const saved = { id: requestId, nickname, text: message, sentAt: now };
    kv.put(keys[0], { day, entries: [...browserEntries, entry] });
    kv.put(keys[1], { day, entries: [...networkEntries, entry] });
    kv.put(historyKey, saved);
    const id = indexPublicMessage(kv, prefix, memberId, historyKey, now);
    const order = inboxOrderKey(historyPrefix, historyKey, now);
    kv.put(inboxPrefix(prefix, memberId) + order, historyKey);
    kv.put(inboxPrefix(prefix, null) + order, historyKey);
    kv.put(totalKey, total + 1);
    return {
      status: "accepted",
      ...counts,
      remaining: remaining - 1,
      total: total + 1,
      contactedToday: true,
      message: publicMessage(id, saved),
    };
  });
}
