import { createRoot } from "react-dom/client";
import { useState, useEffect } from "react";
import { Button } from "../src/components/ui/button";
import { Input } from "../src/components/ui/input";
import { validHours } from "./hours.mjs";
import localHours from "../public/assembly-hours.json";

const label = (h) => h.open + ":00–" + h.close + ":00";
function Hours({ settings, busy, save }) {
  const [live, setLive] = useState(
    location.hostname === "127.0.0.1" ? localHours : null,
  );
  const [edit, setEdit] = useState(null);
  useEffect(() => {
    if (location.hostname === "127.0.0.1") {
      return;
    }
    fetch("/assembly-hours.json", { cache: "no-store" })
      .then((r) => r.json())
      .then(setLive)
      .catch(() => setLive(null));
  }, []);
  const hours = edit ?? settings.hours ?? live;
  const pending =
    settings.hours && (!live || label(settings.hours) !== label(live));
  return (
    <section id="hours">
      <h2>Време гласања</h2>
      <p>
        {location.hostname === "127.0.0.1"
          ? "Локални распоред"
          : "Распоред на сајту"}{" "}
        · {live ? label(live) : "Није доступан"} · Београд
      </p>
      {pending && <p>Сачувано за следеће издање · {label(settings.hours)}</p>}
      <p>
        Промена важи тек када се исти распоред објави на сајту и у систему за
        гласање. Чување не мења данашње гласање само по себи.
      </p>
      {hours && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (await save({ ...settings, hours })) setEdit(null);
          }}
        >
          <div className="line">
            {["open", "close"].map((k) => (
              <label key={k}>
                {k === "open" ? "Почетак" : "Крај"} (сат)
                <Input
                  type="number"
                  min={k === "open" ? 0 : 1}
                  max={k === "open" ? 23 : 24}
                  required
                  value={hours[k] ?? ""}
                  disabled={busy}
                  onChange={(e) =>
                    setEdit({
                      ...hours,
                      [k]:
                        e.target.value === "" ? null : Number(e.target.value),
                    })
                  }
                />
              </label>
            ))}
          </div>
          <p>
            Изаберите један или два цела сата истог дана. Период од 2 до 3 је
            изузет због промене часовника.
          </p>
          <Button type="submit" disabled={busy || !validHours(hours)}>
            Сачувај за следеће издање
          </Button>
        </form>
      )}
      {pending && (
        <p>
          <a
            download="assembly-hours.json"
            href={
              "data:application/json," +
              encodeURIComponent(JSON.stringify(settings.hours))
            }
          >
            Преузми распоред за објаву
          </a>
        </p>
      )}
      {pending && (
        <Button
          variant="outline"
          disabled={busy}
          onClick={async () => {
            if (await save({ ...settings, hours: null })) setEdit(null);
          }}
        >
          Откажи промену
        </Button>
      )}
    </section>
  );
}

function Controls({ settings }) {
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const current = draft ?? settings;
  async function save(value) {
    setBusy(true);
    setStatus("");
    try {
      const r = await fetch("/admin/analitika/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(value),
      });
      if (r.status === 409) {
        setStatus(
          "Подешавања су промењена у другој картици. Освежите страницу пре поновног уноса.",
        );
        return;
      }
      if (!r.ok) throw Error();
      window.dashboardSettings = await r.json();
      window.dispatchEvent(new Event("dashboard-settings"));
      setDraft(null);
      setStatus("Измене су сачуване.");
      return true;
    } catch {
      setStatus("Чување није успело. Проверите везу и пријаву.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <section id="message">
        <h2>Екран на балкону Скупштине</h2>
        <p>
          Порука се приказује и током гласања. Када је уклоните, враћа се
          уобичајено обавештење ван времена гласања.
        </p>
        <p>Тренутна порука · {settings.notice || "Нема посебне поруке"}</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save(current);
          }}
        >
          <label htmlFor="notice">Нова порука</label>
          <Input
            id="notice"
            maxLength={120}
            value={current.notice}
            disabled={busy}
            onChange={(e) => setDraft({ ...current, notice: e.target.value })}
          />
          <small>{current.notice.length} / 120</small>
          <div className="line">
            <Button
              type="submit"
              disabled={
                busy ||
                !current.notice.trim() ||
                current.notice.trim() === settings.notice
              }
            >
              Објави поруку
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy || !settings.notice}
              onClick={() => save({ ...settings, notice: "" })}
            >
              Уклони поруку
            </Button>
          </div>
          {draft && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => setDraft(null)}
            >
              Одбаци нацрт
            </Button>
          )}
        </form>
      </section>
      <Hours
        settings={settings}
        busy={busy || Boolean(draft && draft.notice !== settings.notice)}
        save={save}
      />
      <p role="status">{status}</p>
    </>
  );
}
const root = createRoot(document.getElementById("controls"));
function render() {
  if (window.dashboardSettings)
    root.render(<Controls settings={window.dashboardSettings} />);
}
window.addEventListener("dashboard-settings", render);
render();
