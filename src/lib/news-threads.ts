import type { newsReactions } from "./news-reactions.mjs";

export type Reaction = keyof typeof newsReactions;
export type Vote = -1 | 0 | 1;
export type Discussion = {
  total: number;
  counts: Partial<Record<Reaction, number>>;
  mine: Reaction | null;
  comments?: {
    room?: string;
    id: number;
    body: string;
    nickname: string;
    created: number;
    own: number;
    score: number;
    vote: Vote;
  }[];
};

// Keep each room intact: the Worker derives ownership from both room and token.
// Comment numbers are local to a room and may collide after a merge.
export function joinThreads(ids: string[], threads: Discussion[]): Discussion {
  if (ids.length === 1) return threads[0];
  const counts: Discussion["counts"] = {};
  let total = 0,
    mine: Reaction | null = null;
  for (const thread of threads) {
    total += thread.total;
    mine ??= thread.mine;
    for (const kind of Object.keys(thread.counts) as Reaction[])
      counts[kind] = (counts[kind] ?? 0) + (thread.counts[kind] ?? 0);
  }
  const comments = threads
    .flatMap((thread, i) =>
      (thread.comments ?? []).map((comment) => ({ ...comment, room: ids[i] })),
    )
    .sort((a, b) => b.created - a.created)
    .slice(0, 50);
  return { total, mine, counts, comments };
}

export async function readThreads(
  ids: string[],
  read: (id: string) => Promise<Discussion>,
  write?: { room: string; react: boolean; send: () => Promise<Discussion> },
) {
  if (!write) return joinThreads(ids, await Promise.all(ids.map(read)));
  const index = ids.indexOf(write.room);
  if (index < 0) throw Error("Unknown discussion");
  // Complete all other reads before writing, so a failed read never retries a posted comment.
  const threads = await Promise.all(
    ids.map((id, i) => (i === index ? undefined : read(id))),
  );
  if (write.react && threads.some((t) => t?.mine))
    threads[index] = await read(write.room);
  else threads[index] = await write.send();
  return joinThreads(ids, threads as Discussion[]);
}
