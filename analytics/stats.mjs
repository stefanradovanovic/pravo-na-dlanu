export function update(previous, message, now) {
  if (typeof message !== "string" || message.length > 700) return;
  let data;
  try {
    data = JSON.parse(message);
  } catch {
    return;
  }
  if (
    !data ||
    typeof data.id !== "string" ||
    !/^[a-f0-9-]{36}$/.test(data.id) ||
    (previous && previous.id !== data.id) ||
    typeof data.path !== "string" ||
    !/^\/[\w%./-]{0,400}$/.test(data.path)
  )
    return;
  const minute = Math.floor(now / 60000);
  const minutes = (previous?.minutes ?? []).filter((m) => m > minute - 30);
  if (minutes.at(-1) !== minute) minutes.push(minute);
  return { id: data.id, path: data.path, at: now, minutes };
}

export function summarize(open, closed, now) {
  const current = new Map(),
    five = new Set(),
    thirty = new Set();
  const bins = Array.from({ length: 30 }, () => new Set());
  for (const v of open) {
    if (now - v.at < 75000 && (current.get(v.id)?.at ?? -1) < v.at)
      current.set(v.id, v);
  }
  for (const v of [...open, ...closed]) {
    if (now - v.at >= 1800000) continue;
    thirty.add(v.id);
    if (now - v.at < 300000) five.add(v.id);
    for (const m of v.minutes)
      bins[29 + m - Math.floor(now / 60000)]?.add(v.id);
  }
  const pages = new Map();
  for (const { path } of current.values())
    pages.set(path, (pages.get(path) ?? 0) + 1);
  return {
    now,
    active: current.size,
    five: five.size,
    thirty: thirty.size,
    trend: bins.map((b) => b.size),
    pages: [...pages].sort((a, b) => b[1] - a[1]),
  };
}
