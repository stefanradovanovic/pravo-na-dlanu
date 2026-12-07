// Run against isolated local Convex data only. Short windows exercise real jobs.
import assert from "node:assert/strict";
const base = "http://127.0.0.1:8788/admin/analitika/hall-polls";
async function send(command, status = 200) {
  const response = await fetch(base, {
    method: "POST",
    headers: {
      Origin: new URL(base).origin,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(command),
  });
  assert.equal(response.status, status);
  return response.json();
}
const read = async () => (await (await fetch(base)).json()).polls;
const create = async (question) =>
  (
    await send({
      operation: "create",
      question,
      ticker: "",
      refreshMinutes: 15,
      options: [{ label: "За" }, { label: "Против" }],
    })
  ).polls[0].id;
const a = await create("Проба првог термина"),
  b = await create("Проба следећег термина"),
  c = await create("Проба отказивања");
const schedule = (pollId, revision, scheduledAt, endsAt, status) =>
  send(
    { operation: "schedule", pollId, revision, scheduledAt, endsAt },
    status,
  );
const start = Date.now() + 5000,
  mid = start + 9000,
  end = mid + 8000;
await schedule(a, 0, start, mid);
await schedule(b, 0, mid - 1000, end, 409);
await schedule(b, 0, mid, end);
await schedule(c, 0, end, end + 5000);
await schedule(c, 1, null);
const waitUntil = (t) =>
  new Promise((resolve) => setTimeout(resolve, Math.max(0, t - Date.now())));
await waitUntil(start + 2500);
const first = (await read()).find((p) => p.id === a);
assert.equal(first.status, "open");
await send({ operation: "pause", pollId: a, revision: first.revision });
await waitUntil(mid + 2500);
const polls = await read();
assert.equal(polls.find((p) => p.id === a).status, "finished");
assert.equal(polls.find((p) => p.id === b).status, "open");
await waitUntil(end + 2500);
const final = await read();
assert.equal(final.find((p) => p.id === b).status, "finished");
assert.equal(final.find((p) => p.id === c).status, "draft");
console.log(
  "Verified overlap rejection, cancellation and adjacent polls including a paused close.",
);
