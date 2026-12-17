import type { Story } from "./news";

export type NewsPins = { day: string; ids: string[] };

export async function toggleNewsPin(
  url: string,
  story: Story,
  { day, ids }: NewsPins,
) {
  const active = [story.id, ...(story.mergedIds ?? [])].filter((id) =>
    ids.includes(id),
  );
  let result: NewsPins = { day, ids };
  for (const id of active.length ? active : [story.id]) {
    const response = await fetch(url, {
      method: "POST",
      redirect: "manual",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ day, id, pinned: !active.length }),
    });
    if (!response.ok) throw Error();
    result = await response.json();
  }
  return result;
}
