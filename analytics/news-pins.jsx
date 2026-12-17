import { useEffect, useState } from "react";
import { Pin, PinOff } from "lucide-react";
import { Button } from "../src/components/ui/button";
import { Input } from "../src/components/ui/input";
import { toggleNewsPin } from "../src/lib/news-pins";
import { stories, isPinned } from "../src/lib/news";
import { normalizePersonName } from "../src/lib/search";

export function NewsPins() {
  const [pins, setPins] = useState(null);
  const [rows, setRows] = useState([]);
  const [query, search] = useState("");
  const [busy, setBusy] = useState(true);
  const [message, notify] = useState("");
  function refresh() {
    return Promise.all(
      ["/api/news-pins", "/vesti/feed.json"].map(async (path) => {
        const response = await fetch(path, { cache: "no-store" });
        if (!response.ok) throw Error();
        return response.json();
      }),
    )
      .then(([current, feed]) => {
        setPins(current);
        setRows(
          stories(
            Object.fromEntries(
              Object.entries(feed).filter(([date]) => date >= current.day),
            ),
          ),
        );
        notify("");
      })
      .catch(() => {
        notify("Учитавање није успело. Покушајте поново.");
      })
      .finally(() => setBusy(false));
  }
  useEffect(() => {
    void refresh();
  }, []);
  async function toggle(story) {
    setBusy(true);
    try {
      setPins(await toggleNewsPin("/admin/news-pins", story, pins));
      notify(
        isPinned(story, pins.ids)
          ? "Вест је откачена."
          : "Вест је закачена за све читаоце.",
      );
    } catch {
      notify("Измена није успела. Освежите вести и покушајте поново.");
    } finally {
      setBusy(false);
    }
  }
  const terms = normalizePersonName(query).split(" ");
  const matches = rows
    .filter((s) => terms.every((t) => s.search.includes(t)))
    .sort(
      (a, b) => Number(isPinned(b, pins.ids)) - Number(isPinned(a, pins.ids)),
    );
  return (
    <section
      className="dashboard-card dashboard-control topic-panel"
      aria-label="Закачене вести"
    >
      <div className="topic-heading">
        <h2>Закачене вести</h2>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void refresh();
          }}
        >
          Освежи вести
        </Button>
      </div>
      <p>
        Закачене вести остају на врху за све читаоце до 06:00 (српско време).
      </p>
      <Input
        type="search"
        aria-label="Пронађи вест"
        placeholder="Пронађи вест"
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      <p role="status">
        {message ||
          (busy
            ? "Учитавање…"
            : !matches.length
              ? "Нема вести за овај избор."
              : "")}
      </p>
      <div style={{ maxHeight: "24rem", overflowY: "auto" }}>
        {matches.map((s) => {
          const active = isPinned(s, pins.ids);
          return (
            <div className="topic-row" key={s.id}>
              <div>
                {s.date} · {s.reportedAt ?? s.estimatedEventTime} {s.headline}
              </div>
              <Button
                size="sm"
                disabled={busy}
                variant={active ? "default" : "outline"}
                aria-pressed={active}
                aria-label={(active ? "Откачи" : "Закачи") + " · " + s.headline}
                onClick={() => toggle(s)}
              >
                {active ? <PinOff /> : <Pin />}
                {active ? "Откачи" : "Закачи"}
              </Button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
