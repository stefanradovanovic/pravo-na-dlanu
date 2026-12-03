import assert from "node:assert/strict";
import { test } from "node:test";
import directory from "../content/assembly-directory.json" with { type: "json" };
import http from "../convex/http";
import {
  assemblyRatingPath,
  assemblyVotingPaused,
} from "../convex/ratingContract";

test(
  "the voting pause rejects all rating changes before backend work",
  {
    skip: !assemblyVotingPaused,
  },
  async (t) => {
    const origin = "https://example.org";
    const previous = process.env.RATINGS_ALLOWED_ORIGINS;
    process.env.RATINGS_ALLOWED_ORIGINS = origin;
    t.after(() => {
      if (previous === undefined) delete process.env.RATINGS_ALLOWED_ORIGINS;
      else process.env.RATINGS_ALLOWED_ORIGINS = previous;
    });
    const route = http.lookup(assemblyRatingPath, "POST");
    assert.ok(route);
    const handle = Reflect.get(route[0], "_handler");
    const calls: PropertyKey[] = [];
    const ctx = new Proxy({}, { get: (_, key) => calls.push(key) });
    for (const score of [0, 10, "warning", null]) {
      const response = await handle(
        ctx,
        new Request(origin + assemblyRatingPath, {
          method: "POST",
          headers: { Origin: origin, "Content-Type": "application/json" },
          body: JSON.stringify({
            operation: "write",
            term: directory.term,
            memberId: directory.members[0].id,
            credential: crypto.randomUUID(),
            score,
          }),
        }),
      );
      assert.equal(response.status, 503);
      assert.deepEqual(await response.json(), { status: "unavailable" });
    }
    assert.deepEqual(calls, []);
  },
);
