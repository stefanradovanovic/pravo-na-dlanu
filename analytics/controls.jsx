import { votingDay } from "../src/lib/assembly-voting-week";
import { createRoot } from "react-dom/client";
import { useState } from "react";
import { Button } from "../src/components/ui/button";
import { Input } from "../src/components/ui/input";
import { clock, period, statusAt, validSchedule } from "../src/lib/live-voting";
function minutes(value) {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}
function Hours({ settings, busy, save }) {
  const live = settings.schedule;
  const today = votingDay(settings.now).startsAt;
  const scheduled = live.on === today;
  const [edit, setEdit] = useState(null);
  const form = edit ?? {
    start: clock(live.start),
    end: clock(live.end % 1440),
  };
  const schedule = {
    start: minutes(form.start),
    end: form.end === "00:00" ? 1440 : minutes(form.end),
    on: today,
    paused: scheduled && live.paused,
  };
  const valid = validSchedule(schedule);
  const changed =
    !scheduled || schedule.start !== live.start || schedule.end !== live.end;
  const state = statusAt(live, settings.now);
  return (
    <section id="hours">
      <div className="line">
        <h2>Време гласања</h2>
        <small>Београд · само данас</small>
      </div>
      <p role="status">
        {settings.pending
          ? "Чекамо потврду система за гласање."
          : state.message}
      </p>
      <div className="line">
        <strong>{scheduled ? period(live) : "Нема термина"}</strong>
        {scheduled && (
          <>
            <Button
              type="button"
              variant={live.paused ? "default" : "outline"}
              disabled={busy}
              onClick={() =>
                save({
                  ...settings,
                  schedule: { ...live, paused: !live.paused },
                })
              }
            >
              {live.paused ? "Настави по распореду" : "Паузирај гласање"}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() =>
                save({
                  ...settings,
                  schedule: { ...live, on: 0, paused: false },
                })
              }
            >
              Уклони термин
            </Button>
          </>
        )}
      </div>
      <p>
        Термин важи само данас. Сутра је гласање затворено док не закажете нови
        термин. Наставак важи само у оквиру данашњег термина.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (valid && changed && (await save({ ...settings, schedule })))
            setEdit(null);
        }}
      >
        <div className="line">
          {["start", "end"].map((k) => (
            <label key={k}>
              {k === "start" ? "Почетак" : "Крај"}
              <Input
                type="time"
                required
                value={form[k]}
                disabled={busy}
                onChange={(e) => setEdit({ ...form, [k]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <p>
          {valid
            ? "Крај у 00:00 означава поноћ на крају дана."
            : "Крај мора бити после почетка истог дана или у поноћ."}
        </p>
        <Button type="submit" disabled={busy || !valid || !changed}>
          Закажи за данас
        </Button>
        {edit && (
          <Button type="button" variant="ghost" onClick={() => setEdit(null)}>
            Одустани
          </Button>
        )}
      </form>
      <p>
        Измене важе одмах. Обавештење за посетиоце прати распоред и паузу.
        Резултати се објављују највише 12 пута дневно. Измена термина не обнавља
        дневни лимит.
      </p>
    </section>
  );
}
function Controls({ settings }) {
  const [draft, setDraft] = useState(null);
  const [saving, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const busy = saving || settings.pending;
  const current = draft ? { ...settings, notice: draft.notice } : settings;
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
      if (r.status === 503) {
        setStatus("Чекамо потврду. Систем ће аутоматски покушати поново.");
        return;
      }
      if (!r.ok) throw Error();
      window.dashboardSettings = { ...(await r.json()), now: Date.now() };
      window.dispatchEvent(new Event("dashboard-settings"));
      if (value.notice !== settings.notice) setDraft(null);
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
      <Hours settings={settings} busy={busy} save={save} />
      <p role="status">{status}</p>
      <section id="message">
        <h2>Обавештење о гласању</h2>
        <p>
          Прозор за гласање и екран на балкону приказују исту поруку. Време
          гласања се приказује аутоматски. Овде додајте само посебно обавештење,
          без понављања сатнице.
        </p>
        <p>
          {[statusAt(settings.schedule, settings.now).message, settings.notice]
            .filter(Boolean)
            .join(" · ")}
        </p>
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
