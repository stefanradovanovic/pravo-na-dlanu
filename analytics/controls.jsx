import { assemblyVotingWeek, votingDay } from "../src/lib/assembly-voting-week";
import { snapshotUrl } from "../src/lib/assembly-snapshot-url";
import { term } from "../content/assembly-directory.json";
import { dailyLimits, validLimits } from "../convex/ratingContract";
import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Button } from "../src/components/ui/button";
import { Input } from "../src/components/ui/input";
import { TimeInput } from "../src/components/ui/time-input";
import { validSiteLimit } from "../src/lib/site-voting-usage";
import {
  clock,
  period,
  publicationLimit,
  statusAt,
  validSchedule,
} from "../src/lib/live-voting";

const refreshTime = new Intl.DateTimeFormat("sr-Cyrl-RS", {
  timeZone: "Europe/Belgrade",
  dateStyle: "short",
  timeStyle: "short",
});
const votingCount = new Intl.NumberFormat("sr-Cyrl-RS");

// The acknowledged schedule contains the first slot. Each published results
// snapshot carries the following one, including an explicit null after closing.
function NextRefresh({ schedule, now }) {
  const [next, setNext] = useState(schedule.next);
  const today = votingDay(now).startsAt;
  const active = schedule.on === today && !schedule.paused;
  const due = active && Number.isSafeInteger(next) && next <= now;
  const retryMinute = due ? Math.floor(now / 60000) : null;
  const revision = schedule.revision;
  useEffect(() => {
    if (retryMinute === null) return;
    const controller = new AbortController();
    const week = assemblyVotingWeek(next - 1).startsAt;
    fetch(snapshotUrl(term, week, false), {
      signal: controller.signal,
      cache: "no-store",
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (
          controller.signal.aborted ||
          data?.scheduleRevision !== revision ||
          data.updatedAt < next
        )
          return;
        if (
          data.nextAt === null ||
          (Number.isSafeInteger(data.nextAt) && data.nextAt > next)
        )
          setNext(data.nextAt);
      })
      .catch(() => {
        /* Retry on the next dashboard minute while the snapshot propagates. */
      });
    return () => controller.abort();
  }, [next, retryMinute, revision]);

  let label = "Није заказано";
  if (schedule.day === today && schedule.used >= publicationLimit)
    label = "Дневни лимит је достигнут";
  else if (due) label = "Чека се потврда следећег термина";
  else if (active && next > now)
    label = refreshTime.format(next) + " · српско време";
  return (
    <p role="status">
      Следеће ажурирање резултата · <strong>{label}</strong>
    </p>
  );
}
function minutes(value) {
  if (value === null) return NaN;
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
        <small>Српско време · само данас</small>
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
        <div className="voting-time-fields">
          {["start", "end"].map((k) => (
            <Field key={k}>
              <FieldLabel>{k === "start" ? "Почетак" : "Крај"}</FieldLabel>
              <TimeInput
                hourCycle={24}
                locale="sr-Cyrl-RS"
                required
                value={form[k]}
                disabled={busy}
                aria-describedby="voting-time-help"
                onValueChange={(value) => setEdit({ ...form, [k]: value })}
              />
            </Field>
          ))}
        </div>
        <p id="voting-time-help">
          {form.start === null || form.end === null
            ? "Унесите почетак и крај термина."
            : valid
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
      <p>Измене важе одмах. Обавештење за посетиоце прати распоред и паузу.</p>
    </section>
  );
}
function SiteLimit({ settings, busy, save }) {
  const usage = settings.siteUsage;
  const scheduled = settings.schedule.on === votingDay(settings.now).startsAt;
  const [draft, setDraft] = useState(null);
  const value = draft ?? String(usage?.limit ?? "");
  const limit = Number(value);
  const canSave =
    scheduled &&
    value !== "" &&
    validSiteLimit(limit) &&
    limit !== usage?.limit;
  return (
    <section id="site-usage">
      <div className="line">
        <h2>Лимит гласања за цео сајт</h2>
        <small>
          {scheduled
            ? period(settings.schedule) + " · српско време"
            : "Нема термина"}
        </small>
      </div>
      <dl className="usage-metrics">
        {[
          ["Прихваћене оцене", usage?.vote],
          ["Прихваћене опомене", usage?.warning],
          ["Укупно", usage?.total],
          ["Важећи лимит", usage?.limit],
          ["Преостало", usage?.remaining],
        ].map(([label, count]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{count === undefined ? "—" : votingCount.format(count)}</dd>
          </div>
        ))}
      </dl>
      <p role="status">
        {usage?.confirmedAt
          ? `Последња потврда · ${refreshTime.format(usage.confirmedAt)} · српско време`
          : scheduled
            ? "Чекамо прву потврду за овај термин."
            : "Закажите термин гласања да бисте подесили лимит."}
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (
            canSave &&
            (await save({
              ...settings,
              operation: "site-limit",
              limit,
              siteLimitWindow: settings.schedule.windowId ?? 0,
            }))
          )
            setDraft(null);
        }}
      >
        <label htmlFor="site-limit">Заједнички лимит оцена и опомена</label>
        <Input
          id="site-limit"
          type="number"
          required
          min="0"
          step="1"
          value={value}
          disabled={busy || !scheduled}
          aria-describedby="site-limit-help"
          onValueChange={setDraft}
        />
        <p id="site-limit-help">
          Гласање се затвара чим укупан број достигне лимит. Измена лимита чува
          досадашњи збир. Виши лимит може да отвори гласање у текућем термину
          ако гласање није паузирано. Сваки нови термин почиње са нулом и
          подразумеваним лимитом.
        </p>
        <Button type="submit" disabled={busy || !canSave}>
          Сачувај лимит за цео сајт
        </Button>
        {draft !== null && (
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => setDraft(null)}
          >
            Одустани
          </Button>
        )}
      </form>
    </section>
  );
}
function Limits({ settings, busy, save }) {
  const limits = settings.limits ?? dailyLimits;
  const [draft, setDraft] = useState(null);
  const form = draft ?? limits;
  const value = { vote: Number(form.vote), warning: Number(form.warning) };
  const valid = form.vote !== "" && form.warning !== "" && validLimits(value);
  const changed =
    value.vote !== limits.vote || value.warning !== limits.warning;
  return (
    <section id="limits">
      <h2>Лимити по кориснику у једној рунди</h2>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (
            valid &&
            changed &&
            (await save({ ...settings, operation: "limits", limits: value }))
          )
            setDraft(null);
        }}
      >
        <div className="line">
          {["vote", "warning"].map((k) => (
            <label key={k}>
              {k === "vote" ? "Оцене" : "Опомене"}
              <Input
                type="number"
                required
                min="0"
                step="1"
                value={form[k]}
                disabled={busy}
                onChange={(e) => setDraft({ ...form, [k]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <p>
          Нула искључује ту радњу. Измена важи одмах и за наредне рунде.
          Лимити се обнављају када се гласање поново отвори.
        </p>
        <p>
          Исти посланик може да добије по једну оцену и опомену у једној рунди. Лимити
          важе и за заједничку мрежу.
        </p>
        <Button type="submit" disabled={busy || !valid || !changed}>
          Сачувај лимите
        </Button>
        {draft && (
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => setDraft(null)}
          >
            Одустани
          </Button>
        )}
      </form>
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
          "Подешавања су у међувремену промењена или је почео нови дан. Освежите страницу пре поновног уноса.",
        );
        return;
      }
      if (r.status === 503) {
        setStatus("Чекамо потврду. Систем ће аутоматски покушати поново.");
        return;
      }
      if (!r.ok) throw Error();
      const saved = await r.json();
      if (
        saved.revision >= window.dashboardSettings.revision &&
        saved.now >= window.dashboardSettings.now
      )
        window.dashboardSettings = saved;
      if (typeof BroadcastChannel !== "undefined" && saved.now) {
        const channel = new BroadcastChannel("assembly-schedule");
        channel.postMessage({
          now: saved.now,
          received: Date.now(),
          notice: saved.notice,
          schedule: {
            ...saved.schedule,
            limits: saved.limits,
            publishedAt: saved.publishedAt,
          },
        });
        channel.close();
      }
      window.dispatchEvent(new Event("dashboard-settings"));
      if (!value.operation && value.notice !== settings.notice) setDraft(null);
      setStatus(
        value.operation === "publish"
          ? "Резултати су објављени. Приказ на сајту може кратко да касни."
          : "Измене су сачуване.",
      );
      return true;
    } catch {
      setStatus(
        value.operation === "publish"
          ? "Објава није потврђена. Проверите време последњег ажурирања на ранг-листи."
          : "Чување није успело. Проверите везу и пријаву.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Hours settings={settings} busy={busy} save={save} />
      <section id="publish">
        <h2>Резултати</h2>
        {!settings.pending && (
          <NextRefresh
            key={settings.schedule.revision}
            schedule={settings.schedule}
            now={settings.now}
          />
        )}
        <p>
          Аутоматски се објављују највише 12 пута дневно. Ручна објава је
          додатна и не мења распоред нити отвара гласање.
        </p>
        {settings.publishedAt && (
          <p>
            Последња ручна објава · {refreshTime.format(settings.publishedAt)} ·
            српско време
          </p>
        )}
        <Button
          type="button"
          disabled={busy}
          onClick={() =>
            save({ operation: "publish", revision: settings.revision })
          }
        >
          Објави резултате сада
        </Button>
      </section>
      <p role="status">{status}</p>
      <SiteLimit
        key={
          settings.schedule.windowId + ":" + votingDay(settings.now).startsAt
        }
        settings={settings}
        busy={busy}
        save={save}
      />
      <Limits settings={settings} busy={busy} save={save} />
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
