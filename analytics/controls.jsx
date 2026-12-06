import { assemblyVotingWeek, votingDay } from "../src/lib/assembly-voting-week";
import { snapshotUrl } from "../src/lib/assembly-snapshot-url";
import { term } from "../content/assembly-directory.json";
import { dailyLimits, validLimits } from "../convex/ratingContract";
import { useEffect, useState } from "react";
import { Button } from "../src/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldLabel,
} from "../src/components/ui/field";
import { Input } from "../src/components/ui/input";
import { TimeInput } from "../src/components/ui/time-input";
import { validSiteLimit } from "../src/lib/site-voting-usage";
import {
  clock,
  extendsVotingSchedule,
  fixedRefreshMinutes,
  maxRefreshMinutes,
  minRefreshMinutes,
  publicationLimit,
  statusAt,
  validRefreshMinutes,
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
  if (
    !fixedRefreshMinutes(schedule) &&
    schedule.day === today &&
    schedule.used >= publicationLimit
  )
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
function RefreshInterval({ settings, busy, save }) {
  const saved = settings.schedule.refreshMinutes ?? null;
  const [draft, setDraft] = useState(null);
  const value = draft ?? (saved === null ? "" : String(saved));
  const interval = value === "" ? null : Number(value);
  const canSave =
    !busy &&
    interval !== saved &&
    (interval === null || validRefreshMinutes(interval));
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        if (!canSave) return;
        const saved = await save({
          operation: "refresh-interval",
          revision: settings.revision,
          notice: settings.notice,
          schedule: settings.schedule,
          refreshMinutes: interval,
        });
        if (saved) setDraft(null);
      }}
    >
      <Field className="dashboard-field-with-description">
        <FieldLabel>Пресек гласања (минути)</FieldLabel>
        <Input
          className="dashboard-number-field"
          type="number"
          min={minRefreshMinutes}
          max={maxRefreshMinutes}
          step="1"
          placeholder="Аутоматски"
          disabled={busy}
          value={value}
          onValueChange={setDraft}
        />
        <FieldDescription>
          Унесите {minRefreshMinutes}–{maxRefreshMinutes} минута. Празно поље
          враћа аутоматски распоред.
        </FieldDescription>
      </Field>
      <div className="line">
        <Button type="submit" variant="outline" disabled={!canSave}>
          Сачувај интервал
        </Button>
      </div>
    </form>
  );
}
function minutes(value) {
  if (value === null) return NaN;
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}
function ControlCard({ id, title, description, feedback, children }) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="dashboard-card dashboard-control"
    >
      <div>
        <h2 id={`${id}-title`}>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {children}
      <p className="dashboard-feedback" role="status">
        {feedback}
      </p>
    </section>
  );
}

function Hours({ settings, busy, save, feedback }) {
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
  const incomplete = form.start === null || form.end === null;
  const invalidEnd = !incomplete && !valid;
  const changed =
    !scheduled || schedule.start !== live.start || schedule.end !== live.end;
  const extending = valid && extendsVotingSchedule(live, schedule);
  const state = statusAt(live, settings.now);
  return (
    <ControlCard
      id="hours"
      title="Време гласања"
      description="Термин важи само данас · српско време"
      feedback={feedback}
    >
      <p className="dashboard-inset" role="status">
        {settings.pending
          ? "Чекамо потврду система за гласање."
          : state.message}
      </p>
      {scheduled && (
        <div className="line">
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
        </div>
      )}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (valid && changed && (await save({ ...settings, schedule })))
            setEdit(null);
        }}
      >
        <div className="dashboard-field-pair">
          {["start", "end"].map((k) => (
            <Field key={k}>
              <FieldLabel>{k === "start" ? "Почетак" : "Крај"}</FieldLabel>
              <TimeInput
                hourCycle={24}
                locale="sr-Cyrl-RS"
                required
                value={form[k]}
                disabled={busy}
                aria-invalid={k === "end" && invalidEnd ? true : undefined}
                aria-describedby="voting-time-help"
                onValueChange={(value) => setEdit({ ...form, [k]: value })}
              />
            </Field>
          ))}
        </div>
        <p id="voting-time-help" data-invalid={invalidEnd || undefined}>
          {incomplete
            ? "Унесите почетак и крај термина."
            : invalidEnd
              ? "Крај мора бити после почетка истог дана или у поноћ."
              : extending
                ? "Досадашњи гласови, опомене и искоришћени лимити остају у истом термину."
                : "Крај у 00:00 означава поноћ на крају дана."}
        </p>
        <div className="line dashboard-actions">
          <Button type="submit" disabled={busy || !valid || !changed}>
            {extending ? "Продужи гласање" : "Закажи за данас"}
          </Button>
          {edit && (
            <Button type="button" variant="ghost" onClick={() => setEdit(null)}>
              Одустани
            </Button>
          )}
        </div>
      </form>
    </ControlCard>
  );
}
function SiteLimit({ settings, busy, save, feedback }) {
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
    <ControlCard
      id="site-usage"
      title="Лимит гласања за цео сајт"
      feedback={feedback}
    >
      <dl className="usage-metrics">
        {[
          ["Прихваћене оцене", usage?.vote],
          ["Прихваћене опомене", usage?.warning],
          ["Укупно", usage?.total],
          ["Важећи лимит", usage?.limit],
          ["Преостало", usage?.remaining],
        ].map(([label, count]) => (
          <div key={label} className="dashboard-usage-item">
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
        <Field className="dashboard-field-with-description">
          <FieldLabel>Заједнички лимит оцена и опомена</FieldLabel>
          <Input
            className="dashboard-number-field"
            id="site-limit"
            type="number"
            required
            min="0"
            step="1"
            value={value}
            disabled={busy || !scheduled}
            onValueChange={setDraft}
          />
          <FieldDescription>
            Кад збир достигне лимит, гласање се затвара. Повећање лимита чува
            досадашњи збир и може поново да отвори гласање ако није паузирано.
            Нови термин почиње са нулом и подразумеваним лимитом.
          </FieldDescription>
        </Field>
        <div className="line dashboard-actions">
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
        </div>
      </form>
    </ControlCard>
  );
}
function Limits({ settings, busy, save, feedback }) {
  const limits = settings.limits ?? dailyLimits;
  const [draft, setDraft] = useState(null);
  const form = draft ?? limits;
  const value = { vote: Number(form.vote), warning: Number(form.warning) };
  const valid = form.vote !== "" && form.warning !== "" && validLimits(value);
  const changed =
    value.vote !== limits.vote || value.warning !== limits.warning;
  return (
    <ControlCard
      id="limits"
      title="Лимити по кориснику"
      description="Максималан број оцена и опомена у једној рунди."
      feedback={feedback}
    >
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
        <div className="dashboard-field-pair">
          {["vote", "warning"].map((k) => (
            <Field key={k}>
              <FieldLabel>{k === "vote" ? "Оцене" : "Опомене"}</FieldLabel>
              <Input
                type="number"
                required
                min="0"
                step="1"
                value={form[k]}
                disabled={busy}
                onChange={(e) => setDraft({ ...form, [k]: e.target.value })}
              />
            </Field>
          ))}
        </div>
        <p>
          Нула искључује ту радњу. Измена важи одмах и за наредне рунде. Већ
          дате оцене и опомене рачунају се у нови лимит ове рунде.
        </p>
        <p>
          Исти посланик може да добије по једну оцену и опомену у једној рунди.
          Лимити важе и за заједничку мрежу.
        </p>
        <div className="line dashboard-actions">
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
        </div>
      </form>
    </ControlCard>
  );
}
export function Controls({ settings }) {
  const [draft, setDraft] = useState(null);
  const [saving, setBusy] = useState(false);
  const [activity, setActivity] = useState(null);
  const busy = saving || settings.pending;
  const current = draft ? { ...settings, notice: draft.notice } : settings;
  const feedback = (section) =>
    activity?.section === section ? activity.message : "";
  async function save(section, value) {
    const setStatus = (message) => setActivity({ section, message });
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
    <div className="dashboard-controls">
      <Hours
        settings={settings}
        busy={busy}
        save={(value) => save("hours", value)}
        feedback={feedback("hours")}
      />
      <ControlCard
        id="publish"
        title="Резултати Велике сале"
        feedback={feedback("publish")}
      >
        <RefreshInterval
          settings={settings}
          busy={busy}
          save={(value) => save("publish", value)}
        />
        <div className="line dashboard-actions">
          <Button
            type="button"
            disabled={busy}
            onClick={() =>
              save("publish", {
                operation: "publish",
                revision: settings.revision,
              })
            }
          >
            Објави пресек сада
          </Button>
        </div>
        {!settings.pending && (
          <NextRefresh
            key={settings.schedule.revision}
            schedule={settings.schedule}
            now={settings.now}
          />
        )}
        {settings.schedule.refreshMinutes === undefined && (
          <p>
            Аутоматски распоред има највише 12 објава дневно. За продужени
            термин објаве су на 15 минута и по завршетку гласања.
          </p>
        )}
        {settings.publishedAt && (
          <p>
            Последњи ручни пресек · {refreshTime.format(settings.publishedAt)} ·
            српско време
          </p>
        )}
      </ControlCard>
      <SiteLimit
        key={
          settings.schedule.windowId + ":" + votingDay(settings.now).startsAt
        }
        settings={settings}
        busy={busy}
        save={(value) => save("site-usage", value)}
        feedback={feedback("site-usage")}
      />
      <Limits
        settings={settings}
        busy={busy}
        save={(value) => save("limits", value)}
        feedback={feedback("limits")}
      />
      <ControlCard
        id="message"
        title="Обавештење о гласању"
        description="Иста порука се приказује у прозору за гласање и на екрану на балкону."
        feedback={feedback("message")}
      >
        <p className="dashboard-inset">
          {[statusAt(settings.schedule, settings.now).message, settings.notice]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save("message", current);
          }}
        >
          <Field>
            <FieldLabel>Нова порука</FieldLabel>
            <Input
              id="notice"
              maxLength={120}
              value={current.notice}
              disabled={busy}
              onChange={(e) => setDraft({ ...current, notice: e.target.value })}
            />
            <FieldDescription className="dashboard-character-count">
              {current.notice.length} од 120 знакова
            </FieldDescription>
          </Field>
          <div className="line dashboard-actions">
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
              onClick={() => save("message", { ...settings, notice: "" })}
            >
              Уклони поруку
            </Button>
            {draft && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => setDraft(null)}
              >
                Одбаци нацрт
              </Button>
            )}
          </div>
        </form>
      </ControlCard>
    </div>
  );
}
