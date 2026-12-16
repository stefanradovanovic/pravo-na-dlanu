import { useEffect, useState } from "react";
import { Button } from "../src/components/ui/button";
import { Input } from "../src/components/ui/input";
import { normalizePersonName } from "../src/lib/search";
import {
  builtins,
  standardTopics,
  reviewTopics,
  compileTopics,
  topicSettings,
} from "../scripts/news-topics";

const url = "/admin/analitika/news-topics";
const modes = { include: "Прати", exclude: "Прескочи" };

export function NewsTopics() {
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(null);
  const [rules, setRules] = useState({});
  const [name, setName] = useState("");
  const [headline, setHeadline] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  function load(data) {
    setEditing(false);
    setSaved(data);
    setRules(data.rules);
    setName("");
  }
  useEffect(() => {
    fetch(url, { cache: "no-store" })
      .then((r) => r.json())
      .then(load)
      .catch(() => setMessage("Учитавање није успело. Освежите страницу."));
  }, []);
  if (!saved) return <p role="status">{message || "Учитавање тема…"}</p>;
  const text = normalizePersonName(headline);
  const match = compileTopics(rules)(text);
  const groups = [
    [
      "Додате теме",
      Object.keys(rules).filter((k) => !Object.hasOwn(builtins, k)),
    ],
    ["Редовно праћење", Object.keys(standardTopics)],
    ["Додатна уредничка провера", Object.keys(reviewTopics)],
  ];
  const total = groups.flatMap(([, keys]) => keys);
  const skipped = total.filter((k) => rules[k]?.mode === "exclude").length;
  const visible = groups.map(([title, keys]) => [
    title,
    keys.filter((k) =>
      normalizePersonName(k).includes(normalizePersonName(query)),
    ),
  ]);
  const matching = Object.entries(builtins)
    .filter(([, pattern]) => pattern.test(text))
    .map(([key]) => key);
  const dirty = rules !== saved.rules;
  function change(next) {
    if (!topicSettings.safeParse(next).success) {
      setMessage(
        "Проверите назив. Дозвољено је до 100 правила и до 120 знакова по називу.",
      );
      return false;
    }
    setRules(next);
    setMessage("");
    return true;
  }
  function add(event) {
    event.preventDefault();
    const key = name.trim();
    if (total.some((k) => normalizePersonName(k) === normalizePersonName(key)))
      return setMessage("Тема већ постоји на списку.");
    if (!key || !normalizePersonName(key))
      return setMessage("Унесите назив теме.");
    if (
      change({
        ...rules,
        [key]: { mode: "include" },
      })
    ) {
      setEditing(false);
      setQuery("");
      setName("");
    }
  }
  async function save() {
    setBusy(true);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revision: saved.revision, rules }),
      });
      if (response.status === 409)
        return setMessage(
          "Правила су у међувремену промењена. Освежите страницу пре нове измене.",
        );
      if (!response.ok) throw Error();
      load(await response.json());
      setMessage("Сачувано. Правила важе од следеће провере вести.");
    } catch {
      setMessage("Чување није успело. Проверите везу и величину списка.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="dashboard-card dashboard-control topic-panel"
      aria-label="Теме вести"
    >
      <div className="topic-heading">
        <h2>Теме за прикупљање</h2>
        <small>
          Пратимо {total.length - skipped} · Прескачемо {skipped}
        </small>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setName("");
            setEditing(true);
          }}
        >
          Додај тему
        </Button>
      </div>
      <p>
        Препознајемо оба писма и уобичајене падежне облике. Ако наслов одговара
        и праћеној и прескоченој теми, прескачемо га.
      </p>
      {editing && (
        <form onSubmit={add} className="topic-add">
          <label>
            Назив теме
            <Input
              autoFocus
              required
              maxLength={120}
              disabled={busy}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>

          <div className="line">
            <Button disabled={busy} variant="outline" type="submit">
              Додај на списак
            </Button>
            {editing && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setEditing(false);
                  setQuery("");
                  setName("");
                }}
              >
                Откажи
              </Button>
            )}
          </div>
        </form>
      )}
      <div className="dashboard-field-pair">
        <label>
          Претрага тема
          <Input
            placeholder="Назив теме"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <label>
          Пробни наслов
          <Input
            placeholder="Седница Савета РЕМ-а"
            value={headline}
            onChange={(e) => setHeadline(e.target.value)}
          />
        </label>
      </div>
      {headline && (
        <p role="status">
          {match
            ? modes[match.mode] + " · " + match.name
            : matching.length
              ? "Теме · " + matching.join(", ")
              : "Нема подударања са темама"}
        </p>
      )}
      {!visible.some(([, keys]) => keys.length) && (
        <p>Нема тема за ову претрагу.</p>
      )}
      {visible.map(
        ([title, keys]) =>
          keys.length > 0 && (
            <section className="topic-group" key={title}>
              <h3>
                {title} · {keys.length}
              </h3>
              <div className="topic-grid">
                {keys.map((key) => {
                  const custom = !Object.hasOwn(builtins, key);
                  const rule = rules[key];
                  const on = rule?.mode !== "exclude";
                  return (
                    <div key={key} className="topic-row">
                      <div>
                        {custom ? (
                          <details>
                            <summary>{key}</summary>
                            <div className="line">
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={busy}
                                onClick={() => {
                                  const next = { ...rules };
                                  delete next[key];
                                  change(next);
                                }}
                              >
                                Уклони
                              </Button>
                            </div>
                          </details>
                        ) : (
                          key
                        )}
                      </div>
                      <Button
                        size="sm"
                        variant={on ? "secondary" : "outline"}
                        aria-label={key}
                        aria-pressed={on}
                        disabled={busy}
                        onClick={() => {
                          const next = { ...rules };
                          if (!on && !custom) delete next[key];
                          else
                            next[key] = {
                              ...rule,
                              mode: on ? "exclude" : "include",
                            };
                          change(next);
                        }}
                      >
                        {on ? "Пратимо" : "Прескачемо"}
                      </Button>
                    </div>
                  );
                })}
              </div>
            </section>
          ),
      )}
      <div className="line dashboard-actions topic-save">
        <Button disabled={!dirty || busy || !!name} onClick={save}>
          {busy ? "Чување…" : "Сачувај правила"}
        </Button>
        {dirty && (
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => {
              load(saved);
              setMessage("");
            }}
          >
            Поништи измене
          </Button>
        )}
        <p role="status">{message || (dirty ? "Измене нису сачуване." : "")}</p>
      </div>
    </section>
  );
}
