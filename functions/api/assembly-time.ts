// Independent of cached standings, which can be hours old.
export function onRequestGet() {
  return Response.json(
    { now: Date.now() },
    {
      headers: { "Cache-Control": "no-store" },
    },
  );
}
