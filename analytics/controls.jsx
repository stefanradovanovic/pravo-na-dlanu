import {
  assemblyVotingWeek,
  votingDay,
  votingDate,
} from "../src/lib/assembly-voting-week";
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
import { Textarea } from "../src/components/ui/textarea";
import {
  parseWelcomeNotice,
  welcomeBodyMaxLength,
  welcomeTitleMaxLength,
} from "../src/lib/assembly-welcome-notice";
import {
  Calendar,
  ScheduleFields,
  slotFrom,
  hoursFrom,
  date,
} from "./schedule";
import { isWeekly, validWeekly, weeklyCalendar } from "./weekly.mjs";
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
  windows,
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
  const active = schedule.on >= today && !schedule.paused;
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
    schedule.on === today &&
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

export function ChatControls() {
  const endpoint = "/admin/chat/status";
  const [enabled, setEnabled] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error();
        return response.json();
      })
      .then((status) => setEnabled(status.enabled))
      .catch(() => {
        if (!controller.signal.aborted)
          setError("Статус разговора није учитан. Освежите страницу.");
      });
    return () => controller.abort();
  }, []);

  async function toggleChat() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`${endpoint}?enabled=${enabled ? 0 : 1}`, {
        method: "POST",
      });
      if (!response.ok) throw new Error();
      setEnabled((await response.json()).enabled);
    } catch {
      setError("Промена није потврђена. Освежите страницу и проверите статус.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ControlCard
      id="assembly-chat-control"
      title="Разговор у Скупштини"
      description="Подешавање важи за све просторије Скупштине."
      feedback={
        error ||
        (enabled === null
          ? "Учитавање…"
          : enabled
            ? "Разговор је отворен."
            : "Разговор је заустављен.")
      }
    >
      {enabled !== null && (
        <div className="line">
          <Button
            disabled={busy}
            onClick={toggleChat}
            variant={enabled ? "outline" : "default"}
          >
            {enabled ? "Заустави разговор" : "Покрени разговор"}
          </Button>
        </div>
      )}
    </ControlCard>
  );
}

const weekdays = ["Пон", "Уто", "Сре", "Чет", "Пет", "Суб", "Нед"];
function WeeklyHours({ settings, slots, busy, save, close }) {
  const rule = settings.weekly;
  const source = rule ?? settings.schedule;
  const [form, change] = useState({
    days: rule?.days ?? [],
    start: clock(source.start),
    end: clock(source.end % 1440),
  });
  const weekly = { days: form.days, ...hoursFrom(form) };
  const next = validWeekly(weekly)
    ? weeklyCalendar(slots, rule, settings.now, weekly).weekly
    : null;
  async function apply(value) {
    if (await save({ ...settings, operation: "weekly", weekly: value }))
      close();
  }
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (next) apply(weekly);
      }}
    >
      <h3>Сваке недеље</h3>
      <div className="line" role="group" aria-label="Дани гласања">
        {weekdays.map((label, index) => {
          const active = form.days.includes(index);
          return (
            <Button
              key={label}
              type="button"
              size="sm"
              disabled={busy}
              variant={active ? "default" : "outline"}
              aria-pressed={active}
              onClick={() =>
                change({
                  ...form,
                  days: active
                    ? form.days.filter((d) => d !== index)
                    : [...form.days, index],
                })
              }
            >
              {label}
            </Button>
          );
        })}
      </div>
      <ScheduleFields
        form={form}
        change={change}
        busy={busy}
        now={settings.now}
      />
      <p role="status">
        {next
          ? "Следећи термин: " + date.format(next.on)
          : "Изаберите дане и време гласања."}
      </p>
      <p>
        Распоред важи док га не искључите. У случају преклапања предност има
        једнократни термин.
      </p>
      {rule &&
        isWeekly(settings.schedule, rule) &&
        statusAt(settings.schedule, settings.now).open && (
          <p>Искључивање понављања прекида и текући недељни термин.</p>
        )}
      <div className="line dashboard-actions">
        <Button type="submit" disabled={busy || !next}>
          Сачувај недељни распоред
        </Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={close}>
          Одустани
        </Button>
        {rule && (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => apply(null)}
          >
            Искључи понављање
          </Button>
        )}
      </div>
    </form>
  );
}

function Hours({ settings, busy, save, feedback }) {
  const live = settings.schedule;
  const today = votingDay(settings.now).startsAt;
  const slots = [live, ...(settings.queue ?? [])].filter(
    (s) => s.on && windows(s, s.on).at(-1)?.end > settings.now,
  );
  const id = (s) => [s.on, s.start, s.end].join("-");
  const [selected, select] = useState(null);
  const [edit, setEdit] = useState(null);
  const target =
    selected === "new"
      ? null
      : (slots.find((s) => id(s) === selected) ?? slots[0]);
  const source = target ?? live;
  const form = edit ?? {
    date: votingDate(target?.on ?? today),
    start: clock(source.start),
    end: clock(source.end % 1440),
  };
  const parsed = slotFrom(form);
  const schedule = parsed && {
    ...parsed.slot,
    paused: target?.paused ?? false,
  };
  const others = slots.filter((s) => s !== target);
  const overlap =
    schedule &&
    others.some(
      (s) =>
        s.on === schedule.on &&
        s.start < schedule.end &&
        schedule.start < s.end,
    );
  const extending =
    schedule && target === live && extendsVotingSchedule(live, schedule);
  const valid =
    schedule &&
    parsed.end > settings.now &&
    schedule.on >= today &&
    !overlap &&
    (!target || id(schedule) !== id(target));
  function choose(key) {
    select(key);
    setEdit(null);
  }
  async function update(calendar, next = null) {
    if (await save({ ...settings, operation: "calendar", calendar }))
      choose(next);
  }
  const items = slots.map((s) => {
    const ranges = windows(s, s.on);
    return {
      id: id(s),
      start: ranges[0].start,
      end: ranges.at(-1).end,
      title: isWeekly(s, settings.weekly) ? "Недељни термин" : "Гласање",
      paused: s.paused,
      slot: s,
    };
  });
  return (
    <ControlCard id="hours" title="Време гласања" feedback={feedback}>
      <p className="dashboard-inset" role="status">
        {settings.pending
          ? "Чекамо потврду система за гласање."
          : statusAt(live, settings.now).message}
      </p>
      <Calendar
        items={items}
        now={settings.now}
        busy={busy}
        edit={(item) => choose(item.id)}
        remove={(item) => update(slots.filter((s) => s !== item.slot))}
      />
      {settings.weekly && (
        <p>
          Сваке недеље ·{" "}
          {weekdays
            .filter((_, i) => settings.weekly.days.includes(i))
            .join(", ")}{" "}
          · {clock(settings.weekly.start)}–{clock(settings.weekly.end)}
        </p>
      )}
      {selected === "weekly" ? (
        <WeeklyHours
          settings={settings}
          slots={slots}
          busy={busy}
          save={save}
          close={() => choose(null)}
        />
      ) : (
        <>
          <div className="line">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => choose("weekly")}
            >
              {settings.weekly ? "Измени недељни распоред" : "Недељни распоред"}
            </Button>
            {slots.length > 0 && (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => choose("new")}
              >
                Нови термин
              </Button>
            )}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (valid) update([...others, schedule], id(schedule));
            }}
          >
            <h3>{target ? "Измена термина" : "Нови термин"}</h3>
            <ScheduleFields
              form={form}
              change={setEdit}
              busy={busy}
              now={settings.now}
            />
            {parsed && parsed.end <= settings.now && (
              <p role="alert">Изаберите термин који се још није завршио.</p>
            )}
            {overlap && (
              <p role="alert">Термин се преклапа са другим гласањем.</p>
            )}
            {extending && (
              <p>
                Досадашњи гласови, опомене и искоришћени лимити остају у истом
                термину.
              </p>
            )}
            <div className="line dashboard-actions">
              <Button type="submit" disabled={busy || !valid}>
                {extending
                  ? "Продужи гласање"
                  : target
                    ? "Сачувај термин"
                    : schedule?.on === today
                      ? "Закажи за данас"
                      : "Закажи гласање"}
              </Button>
              {edit && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setEdit(null)}
                >
                  Одустани
                </Button>
              )}
            </div>
          </form>
          {target && (
            <div className="line">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  update(
                    [...others, { ...target, paused: !target.paused }],
                    id(target),
                  )
                }
              >
                {target.paused ? "Настави по распореду" : "Паузирај гласање"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() => update(others)}
              >
                {isWeekly(target, settings.weekly)
                  ? "Прескочи термин"
                  : "Уклони термин"}
              </Button>
            </div>
          )}
        </>
      )}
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
function WelcomeNoticeControls({ published, busy, feedback, save }) {
  const [draft, setDraft] = useState(null);
  const fields = draft ?? published ?? { title: "", body: "" };
  const notice = parseWelcomeNotice(fields);
  const previousNoticeId = draft
    ? draft.previousNoticeId
    : (published?.id ?? null);
  const canPublish =
    notice &&
    (notice.title !== published?.title || notice.body !== published?.body);

  function edit(field, value) {
    setDraft({ ...fields, previousNoticeId, [field]: value });
  }

  async function publish(value, previousId) {
    const saved = await save({
      operation: "welcome-notice",
      previousNoticeId: previousId,
      welcomeNotice: value,
    });
    if (saved) setDraft(null);
  }

  return (
    <ControlCard
      id="welcome-notice"
      title="Почетно обавештење у Скупштини"
      description="Објављена порука замењује подразумевани прозор при уласку у 3Д Скупштину."
      feedback={
        feedback ||
        (published
          ? "Почетно обавештење је објављено."
          : "Приказује се подразумевани прозор.")
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (canPublish && !busy) void publish(notice, previousNoticeId);
        }}
      >
        <Field>
          <FieldLabel>Наслов почетног обавештења</FieldLabel>
          <Input
            required
            maxLength={welcomeTitleMaxLength}
            disabled={busy}
            value={fields.title}
            onValueChange={(value) => edit("title", value)}
          />
        </Field>
        <Field>
          <FieldLabel>Текст почетног обавештења</FieldLabel>
          <Textarea
            required
            rows={4}
            maxLength={welcomeBodyMaxLength}
            disabled={busy}
            value={fields.body}
            onValueChange={(value) => edit("body", value)}
          />
        </Field>
        <div className="line dashboard-actions">
          <Button type="submit" disabled={busy || !canPublish}>
            Објави почетно обавештење
          </Button>
          <Button
            variant="outline"
            disabled={busy || !published}
            onClick={() => publish(null, published.id)}
          >
            Врати подразумевани прозор
          </Button>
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
      const r = await fetch("/admin/settings", {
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
          welcomeNotice: saved.welcomeNotice,
          deputyMessagesEnabled: saved.deputyMessagesEnabled,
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
  const enabled = settings.deputyMessagesEnabled !== false;
  return (
    <div className="dashboard-controls">
      <Hours
        key={[
          settings.schedule.on,
          settings.schedule.start,
          settings.schedule.end,
        ].join("-")}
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

      <WelcomeNoticeControls
        published={settings.welcomeNotice}
        busy={saving}
        feedback={feedback("welcome-notice")}
        save={(value) => save("welcome-notice", value)}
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
      <ChatControls />
      <ControlCard
        id="deputy-message-settings"
        title="Пријем порука"
        feedback={feedback("deputy-messages")}
      >
        <p className="dashboard-inset">
          {enabled
            ? "Поруке посланицима су омогућене."
            : "Поруке посланицима су онемогућене."}
        </p>
        <div className="line dashboard-actions">
          <Button
            variant={enabled ? "outline" : "default"}
            disabled={saving}
            onClick={() =>
              save("deputy-messages", {
                operation: "deputy-messages",
                enabled: !enabled,
                previousEnabled: enabled,
              })
            }
          >
            {enabled ? "Онемогући поруке" : "Омогући поруке"}
          </Button>
        </div>
      </ControlCard>
    </div>
  );
}
