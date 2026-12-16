import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import worker from "../scripts/news-worker.mjs";
import {
  discussion,
  initDiscussion,
  reserveComment,
  updateDiscussion,
} from "../scripts/news-discussion.mjs";

function database() {
  // Node 24 includes SQLite. The project's Node 20 declarations predate it.
  const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");
  const db = new DatabaseSync(":memory:");
  const sql = {
    exec(query: string, ...args: (string | number)[]) {
      return db.prepare(query).all(...args);
    },
  };
  initDiscussion(sql);
  return sql;
}

function room() {
  const sql = database();
  return (owner: string, action: string, value?: unknown) =>
    updateDiscussion(sql, owner, action, value);
}

test("comments share a rolling minute across stories but nicknames do not confer ownership", async () => {
  const sql = database();
  const a = crypto.randomUUID();
  const b = crypto.randomUUID();
  let now = 1000;
  const rooms = new Map<string, ReturnType<typeof database>>();
  const env = {
    DISCUSSION_LIMIT: { limit: () => ({ success: true }) },
    DISCUSSIONS: {
      getByName(story: string) {
        if (!rooms.has(story)) rooms.set(story, database());
        return {
          reserve: (reader: string) => reserveComment(sql, reader, now),
          update: (
            owner: string,
            action: string,
            value: string,
            nickname: string,
          ) =>
            updateDiscussion(rooms.get(story), owner, action, value, nickname),
        };
      },
    },
  };
  const post = (token: string, suffix: string, nickname = " Ана ") => {
    const body = JSON.stringify({
      story: "vest-2026-12-16-" + suffix,
      token,
      nickname,
      action: "comment",
      value: "Вест",
    });
    return discussion(
      new Request("https://example.org/discussion", {
        method: "POST",
        headers: {
          Origin: "https://pravonadlanu.com",
          "Content-Length": String(Buffer.byteLength(body)),
        },
        body,
      }),
      env,
    );
  };
  assert.equal((await post(a, "abc", "a".repeat(31))).status, 400);
  assert.equal((await post(a, "abc")).status, 200);
  const second = await post(a, "def");
  assert.equal(second.status, 429);
  assert.equal(second.headers.get("Retry-After"), "60");
  const { comments } = await (await post(b, "abc")).json();
  assert.equal(comments[1].nickname, "Ана");
  assert.equal(comments[1].own, 0);
  now += 59999;
  assert.equal((await post(a, "def")).headers.get("Retry-After"), "1");
  now++;
  assert.equal((await post(a, "def")).status, 200);
});

test("only authenticated editors can remove another reader's comment", async () => {
  const key = "a".repeat(64);
  const story = "vest-2026-12-16-abc";
  const removed: [string, number][] = [];
  const env = {
    KEY_HASH: createHash("sha256").update(key).digest("hex"),
    DISCUSSIONS: {
      getByName: (name: string) => ({
        remove: (id: number) => removed.push([name, id]),
      }),
    },
  };
  const remove = (token: string) =>
    worker.fetch(
      new Request("https://example.org/remove-comment", {
        method: "POST",
        headers: { Authorization: "Bearer " + token },
        body: JSON.stringify({ story, id: 42 }),
      }),
      env,
    );
  assert.equal((await remove("b".repeat(64))).status, 403);
  assert.deepEqual(removed, []);
  assert.equal((await remove(key)).status, 204);
  assert.deepEqual(removed, [[story, 42]]);
});

test("the discussion counts all comments, including those outside the latest 50", () => {
  const update = room();
  for (let i = 0; i < 51; i++) update("a", "comment", String(i));
  const result = update("b", "read");
  assert.equal(result.total, 51);
  assert.equal(result.comments.length, 50);
  assert.equal(update("b", "delete", result.comments[0].id).total, 51);
  assert.equal(update("a", "delete", result.comments[0].id).total, 50);
});

test("visible story counts are batched without exposing reader data", async () => {
  const ids = ["vest-2026-12-16-abc", "vest-2026-12-16-def"];
  const totals = async (stories: string[]) => {
    const body = JSON.stringify({ action: "totals", stories });
    return discussion(
      new Request("https://example.org/discussion", {
        method: "POST",
        headers: {
          Origin: "https://pravonadlanu.com",
          "Content-Length": String(body.length),
        },
        body,
      }),
      {
        DISCUSSIONS: {
          getByName: (id: string) => ({
            summary: () => ({ total: ids.indexOf(id) }),
          }),
        },
      },
    );
  };
  assert.deepEqual(await (await totals(ids)).json(), {
    [ids[0]]: { total: 0 },
    [ids[1]]: { total: 1 },
  });
  assert.equal((await totals(["invalid"])).status, 400);
  assert.equal((await totals(Array(26).fill(ids[0]))).status, 400);
});

test("only the first reaction from each reader counts per story", () => {
  const update = room();
  update("a", "react", "important");
  update("a", "react", "important");
  update("b", "react", "important");
  const result = update("a", "react", "support");
  assert.equal(result.counts.important, 2);
  assert.equal(result.counts.support, 0);
  assert.equal(result.counts.concern, 0);
  assert.equal(result.mine, "important");
  assert.equal(update("a", "react", null).counts.important, 2);
  assert.equal(room()("a", "react", "support").mine, "support");
  assert.equal(update("b", "read").mine, "important");
});

test("news comments expose no owner secret and only their author can delete", () => {
  const update = room();
  const { comments } = update("reader-a", "comment", "  Здраво  ");
  assert.equal(comments[0].own, 1);
  assert.equal(comments[0].body, "Здраво");
  assert.ok(!JSON.stringify(comments).includes("reader-a"));
  assert.equal(update("reader-b", "delete", comments[0].id).comments[0].own, 0);
  assert.deepEqual(update("reader-a", "delete", comments[0].id).comments, []);
});

test("comment votes are independent, replaceable and removed with the comment", () => {
  const sql = database();
  const update = (reader: string, action: string, value?: unknown) =>
    updateDiscussion(sql, reader, action, value).comments;
  const [{ id }] = update("author", "comment", "Први");
  update("author", "comment", "Други");
  const vote = (reader: string, direction: number) =>
    update(reader, "vote", { id, direction })[1];
  vote("author", 1);
  vote("author", -1);
  assert.deepEqual(sql.exec("SELECT * FROM comment_votes"), []);
  // Votes cast before the self-voting restriction no longer count.
  sql.exec("INSERT INTO comment_votes (comment_id, voter, direction) VALUES (?, ?, ?)", id, "author", 1);
  assert.equal(update("author", "read")[1].vote, 0);
  assert.equal(vote("a", 1).score, 1);
  assert.equal(vote("a", 1).score, 1);
  assert.equal(vote("b", 1).score, 2);
  assert.equal(vote("a", -1).score, 0);
  assert.equal(update("b", "read")[1].vote, 1);
  assert.equal(update("a", "read")[1].vote, -1);
  assert.equal(update("b", "read")[0].score, 0);
  assert.equal(vote("b", 0).score, -1);
  update("author", "delete", id);
  vote("a", 1);
  assert.deepEqual(sql.exec("SELECT * FROM comment_votes"), []);
});

test("invalid and throttled posts never reach storage", async () => {
  for (const [action, value, status] of [
    ["comment", " ", 400],
    ["comment", "a".repeat(501), 400],
    ["react", "bad", 400],
    ["react", null, 400],
    ["vote", { id: 1, direction: 2 }, 400],
    ["vote", { id: 0, direction: 1 }, 400],
    ["vote", { id: 1, direction: -1 }, 429],
    ["comment", "Тест", 429],
  ]) {
    const body = JSON.stringify({
      story: "vest-2026-12-16-abc",
      token: crypto.randomUUID(),
      action,
      value,
    });
    const request = new Request("https://example.org/discussion", {
      method: "POST",
      headers: {
        Origin: "https://pravonadlanu.com",
        "Content-Length": String(Buffer.byteLength(body)),
      },
      body,
    });
    const response = await discussion(request, {
      DISCUSSION_LIMIT: { limit: () => ({ success: false }) },
    });
    assert.equal(response.status, status);
  }
});

test("merged discussions retain comments with colliding IDs, votes, ownership and every reaction", async () => {
  const { readThreads } = await import("../src/lib/news-threads");
  const first = room(),
    second = room();
  const ids = ["a", "b"];
  first("author", "comment", "Први");
  second("reader", "comment", "Други");
  first("reader", "vote", { id: 1, direction: 1 });
  second("author", "vote", { id: 1, direction: -1 });
  first("other", "react", "support");
  second("reader", "react", "support");
  second("other", "react", "important");
  const read = async (id: string) =>
    (id === "a" ? first : second)("reader", "read");
  const result = await readThreads(ids, read);
  assert.equal(result.total, 2);
  assert.equal(result.mine, "support");
  assert.equal(result.counts.support, 2);
  assert.equal(result.counts.important, 1);
  const a = result.comments!.find((c) => c.room === "a")!;
  const b = result.comments!.find((c) => c.room === "b")!;
  assert.deepEqual([a.id, a.vote, a.score, a.own], [1, 1, 1, 0]);
  assert.deepEqual([b.id, b.score, b.own], [1, -1, 1]);
  await readThreads(ids, read, {
    room: "a",
    react: true,
    send: async () => assert.fail("Already reacted in another room"),
  });
  const after = await readThreads(ids, read, {
    room: b.room!,
    react: false,
    send: async () => second("reader", "delete", b.id),
  });
  assert.equal(after.total, 1);
  assert.equal(after.comments![0].body, "Први");
  assert.equal(after.counts.support, 2);
});
