import { newsReactions } from "../src/lib/news-reactions.mjs";
const storyPattern = /^vest-\d{4}-\d{2}-\d{2}-[a-z0-9]{1,7}$/;
const reactions = Object.keys(newsReactions);

// Called only after the news editor's bearer token has been verified.
export async function removeComment(request, env) {
  const data = await request.json().catch(() => null);
  if (
    typeof data?.story !== "string" ||
    !storyPattern.test(data.story) ||
    !Number.isSafeInteger(data.id) ||
    data.id < 1
  )
    return new Response(null, { status: 400 });
  await env.DISCUSSIONS.getByName(data.story).remove(data.id);
  return new Response(null, { status: 204 });
}

export async function discussion(request, env) {
  const origin = request.headers.get("Origin");
  const local = new URL(request.url).hostname === "127.0.0.1";
  if (
    origin !== "https://pravonadlanu.com" &&
    !(local && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin))
  )
    return new Response(null, { status: 403 });
  const headers = {
    "Access-Control-Allow-Origin": origin,
    "Cache-Control": "no-store",
  };
  const reject = (status) => new Response(null, { status, headers });
  if (
    request.method !== "POST" ||
    !request.headers.get("Content-Type")?.startsWith("text/plain")
  )
    return reject(400);
  const length = Number(request.headers.get("Content-Length"));
  if (!length || length > 4096) return reject(413);
  const data = await request.json().catch(() => null);
  if (data?.action === "totals") {
    const ids = data.stories;
    if (
      !Array.isArray(ids) ||
      !ids.length ||
      ids.length > 25 ||
      !ids.every((id) => typeof id === "string" && storyPattern.test(id))
    )
      return reject(400);
    if (
      data.token != null &&
      (typeof data.token !== "string" || !/^[a-f0-9-]{36}$/.test(data.token))
    )
      return reject(400);
    const totals = await Promise.all(
      [...new Set(ids)].map(async (id) => [
        id,
        await env.DISCUSSIONS.getByName(id).summary(
          data.token ? await readerId(id, data.token) : "",
        ),
      ]),
    );
    return Response.json(Object.fromEntries(totals), { headers });
  }
  if (!validDiscussion(data)) return reject(400);
  if (data.action !== "read") {
    const key = request.headers.get("CF-Connecting-IP") || "local";
    if (!(await env.DISCUSSION_LIMIT.limit({ key })).success)
      return reject(429);
  }
  const owner = await readerId(data.story, data.token);
  if (data.action === "comment") {
    const reader = await readerId("comment-limit:", data.token);
    const wait =
      await env.DISCUSSIONS.getByName("comment-limit").reserve(reader);
    if (wait) {
      return new Response(null, {
        status: 429,
        headers: {
          ...headers,
          "Retry-After": String(wait),
          "Access-Control-Expose-Headers": "Retry-After",
        },
      });
    }
  }
  const room = env.DISCUSSIONS.getByName(data.story);
  const result = await room.update(
    owner,
    data.action,
    data.value,
    data.action === "comment" ? data.nickname?.trim() : undefined,
  );
  return Response.json(result, { headers });
}

async function readerId(story, token) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(story + token),
  );
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

function validDiscussion(data) {
  if (
    typeof data?.story !== "string" ||
    !storyPattern.test(data.story) ||
    typeof data.token !== "string" ||
    !/^[a-f0-9-]{36}$/.test(data.token)
  )
    return false;
  const { action, value } = data;
  switch (action) {
    case "read":
      return true;
    case "react":
      return reactions.includes(value);
    case "vote":
      return (
        Number.isSafeInteger(value?.id) &&
        value.id > 0 &&
        [-1, 0, 1].includes(value.direction)
      );
    case "comment":
      if (
        data.nickname != null &&
        (typeof data.nickname !== "string" ||
          data.nickname.length > 30 ||
          /[\p{Cc}\p{Cf}]/u.test(data.nickname))
      )
        return false;
      return typeof value === "string" && value.length <= 500 && !!value.trim();
    case "delete":
      return Number.isSafeInteger(value) && value > 0;
    default:
      return false;
  }
}

// A single coordinator serializes reservations across stories. Only the most
// recent minute of anonymous reader hashes is needed.
export function reserveComment(sql, reader, now = Date.now()) {
  sql.exec(
    "CREATE TABLE IF NOT EXISTS cooldown (reader TEXT PRIMARY KEY, until INTEGER NOT NULL)",
  );
  sql.exec("DELETE FROM cooldown WHERE until <= ?", now);
  const [existing] = sql.exec(
    "SELECT until FROM cooldown WHERE reader = ?",
    reader,
  );
  if (existing) return Math.ceil((existing.until - now) / 1000);
  sql.exec("INSERT INTO cooldown VALUES (?, ?)", reader, now + 60000);
  return 0;
}

export function initDiscussion(sql) {
  sql.exec(
    "CREATE TABLE IF NOT EXISTS reactions (owner TEXT PRIMARY KEY, kind TEXT NOT NULL)",
  );
  sql.exec(
    "CREATE TABLE IF NOT EXISTS comments (id INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL, body TEXT NOT NULL, created INTEGER NOT NULL, nickname TEXT NOT NULL DEFAULT '')",
  );
  sql.exec(`CREATE TABLE IF NOT EXISTS comment_votes (
    comment_id INTEGER NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
    voter TEXT NOT NULL,
    direction INTEGER NOT NULL CHECK (direction IN (-1, 1)),
    PRIMARY KEY (comment_id, voter)
  )`);
  if (
    !Array.from(sql.exec("PRAGMA table_info(comments)")).some(
      (column) => column.name === "nickname",
    )
  )
    sql.exec(
      "ALTER TABLE comments ADD COLUMN nickname TEXT NOT NULL DEFAULT ''",
    );
}

export function commentTotal(sql) {
  return Array.from(sql.exec("SELECT count(*) AS total FROM comments"))[0]
    .total;
}

export function updateDiscussion(sql, owner, action, value, nickname = "") {
  // The owner key is unique within this story, even for concurrent requests.
  if (action === "react" && reactions.includes(value))
    sql.exec("INSERT OR IGNORE INTO reactions VALUES (?, ?)", owner, value);
  if (action === "comment")
    sql.exec(
      "INSERT INTO comments (owner, body, created, nickname) VALUES (?, ?, ?, ?)",
      owner,
      value.trim(),
      Date.now(),
      nickname,
    );
  if (action === "delete")
    sql.exec("DELETE FROM comments WHERE id = ? AND owner = ?", value, owner);
  if (action === "vote") {
    if (value.direction === 0)
      sql.exec(
        "DELETE FROM comment_votes WHERE comment_id = ? AND voter = ?",
        value.id,
        owner,
      );
    else
      sql.exec(
        `INSERT OR REPLACE INTO comment_votes (comment_id, voter, direction)
         SELECT id, ?, ? FROM comments WHERE id = ? AND owner <> ?`,
        owner,
        value.direction,
        value.id,
        owner,
      );
  }

  const summary = discussionSummary(sql, owner);
  const comments = Array.from(
    sql.exec(
      `SELECT id, body, created, nickname, owner = ? AS own,
         COALESCE((SELECT sum(direction) FROM comment_votes WHERE comment_id = comments.id AND voter <> comments.owner), 0) AS score,
         COALESCE((SELECT direction FROM comment_votes WHERE comment_id = comments.id AND voter = ? AND voter <> comments.owner), 0) AS vote
       FROM comments ORDER BY id DESC LIMIT 50`,
      owner,
      owner,
    ),
  );
  return { ...summary, comments };
}

export function discussionSummary(sql, owner) {
  const counts = Object.fromEntries(reactions.map((kind) => [kind, 0]));
  let mine = null;
  for (const row of sql.exec(
    "SELECT kind, count(*) AS total, max(owner = ?) AS selected FROM reactions GROUP BY kind",
    owner,
  )) {
    counts[row.kind] = row.total;
    if (row.selected) mine = row.kind;
  }
  return { counts, mine, total: commentTotal(sql) };
}
