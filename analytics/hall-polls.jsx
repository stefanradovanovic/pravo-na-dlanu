import { useEffect, useState } from "react";
import { Calendar, ScheduleFields, slotFrom, localTime } from "./schedule";
import { votingDate } from "../src/lib/assembly-voting-week";
import { members } from "../content/assembly-directory.json";
import {
  hallInitialTicker,
  hallPollDefaultRefreshMinutes,
  hallPollMaxOptions,
  hallPollMaxRefreshMinutes,
  hallPollTextLimit,
  officeCandidatePresets,
  pollPortraitLimit,
} from "../convex/hallPollContract";
import { Button } from "../src/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../src/components/ui/dialog";
import { Field, FieldLabel } from "../src/components/ui/field";
import { Input } from "../src/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../src/components/ui/select";

const endpoint = "/admin/hall-polls";
const statusLabel = {
  draft: "Нацрт",
  open: "Отворена",
  paused: "Паузирана",
  finished: "Завршена",
};
const dateTime = new Intl.DateTimeFormat("sr-Cyrl-RS", {
  timeZone: "Europe/Belgrade",
  dateStyle: "short",
  timeStyle: "short",
});
const pollLabel = (poll) =>
  poll.question +
  " · " +
  (poll.scheduledAt
    ? dateTime.format(poll.scheduledAt)
    : statusLabel[poll.status]);
const number = new Intl.NumberFormat("sr-Cyrl-RS");
const candidateIds = ["1559", "1532", "1561", "1476"];
const blankForm = () => ({
  question: "",
  ticker: "",
  refreshMinutes: String(hallPollDefaultRefreshMinutes),
  options: [
    { key: 0, label: "" },
    { key: 1, label: "" },
  ],
});
const deputyOptions = members.map(({ id, name }) => ({
  value: id,
  label: name,
}));
const cardOptions = [
  ...officeCandidatePresets.map(({ id, label }) => ({ value: id, label })),
  ...deputyOptions,
].sort((a, b) => a.label.localeCompare(b.label, "sr-Cyrl"));
const photoErrorMessage =
  "Фотографију није могуће обрадити. Изаберите другу слику.";

async function encodePortrait(file) {
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 220;
    canvas.height = 290;
    const context = canvas.getContext("2d");
    if (!context) throw Error();
    const scale = Math.max(
      canvas.width / image.width,
      canvas.height / image.height,
    );
    const width = image.width * scale;
    const height = image.height * scale;
    context.drawImage(
      image,
      (canvas.width - width) / 2,
      (canvas.height - height) / 2,
      width,
      height,
    );
    const data = canvas.toDataURL("image/jpeg", 0.78);
    const jpeg = data.split(",")[1];
    if (
      !data.startsWith("data:image/jpeg;") ||
      !jpeg ||
      jpeg.length > pollPortraitLimit
    )
      throw Error();
    return jpeg;
  } finally {
    image.close();
  }
}

async function optionPayload({ label, cardId, photo }) {
  if (!cardId || cardId === "text")
    return {
      label,
      ...(photo && { portraitJpeg: await encodePortrait(photo) }),
    };
  const preset = officeCandidatePresets.find(({ id }) => id === cardId);
  if (preset) return { label: preset.label, presetId: preset.id };
  return { label, deputyId: cardId };
}

function PollOptionFields({
  option,
  change,
  title,
  suffix = "",
  usedIds,
  disabled,
}) {
  const { label, cardId } = option;
  const customLabel = "Нова картица";
  const selection = cardId ?? (usedIds ? null : "text");
  return (
    <>
      <Field>
        <FieldLabel>{title}</FieldLabel>
        <Select
          value={selection}
          onValueChange={(value) =>
            change({
              cardId: value ?? undefined,
            })
          }
          items={[{ value: "text", label: customLabel }, ...cardOptions]}
          disabled={disabled}
        >
          <SelectTrigger>
            <SelectValue placeholder="Изаберите посланика или кандидата" />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            <SelectItem value="text">{customLabel}</SelectItem>
            {cardOptions.map(({ value, label: name }) => (
              <SelectItem
                key={value}
                value={value}
                disabled={usedIds?.has(value)}
              >
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      {selection === "text" && (
        <Field>
          <FieldLabel>
            Име кандидата
            {suffix}
          </FieldLabel>
          <Input
            value={label}
            onChange={(event) => change({ label: event.target.value })}
            required
            maxLength={85}
            disabled={disabled}
          />
        </Field>
      )}
      {selection === "text" && (
        <Field>
          <FieldLabel>Фотографија кандидата{suffix} (необавезно)</FieldLabel>
          <Input
            type="file"
            accept="image/*"
            onChange={(event) => change({ photo: event.target.files?.[0] })}
            disabled={disabled}
          />
        </Field>
      )}
    </>
  );
}

function PollForm({ now, busy, create }) {
  const [form, setForm] = useState(blankForm);
  const [time, setTime] = useState(() => ({
    date: votingDate(now),
    start: "18:00",
    end: "20:00",
  }));
  const parsed = slotFrom(time);
  const [nextKey, setNextKey] = useState(2);
  const [encoding, setEncoding] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const update = (values) =>
    setForm((previous) => ({ ...previous, ...values }));
  function updateOption(key, values) {
    setForm((previous) => ({
      ...previous,
      options: previous.options.map((option) =>
        option.key === key ? { ...option, ...values } : option,
      ),
    }));
  }
  return (
    <form
      className="hall-poll-form"
      onSubmit={async (event) => {
        event.preventDefault();
        const draft = event.nativeEvent.submitter?.value === "draft";
        if (busy || encoding || (!draft && !(parsed?.start > Date.now())))
          return;
        setPhotoError("");
        setEncoding(true);
        let options;
        try {
          options = await Promise.all(form.options.map(optionPayload));
        } catch {
          setPhotoError(photoErrorMessage);
          return;
        } finally {
          setEncoding(false);
        }
        if (
          await create({
            operation: "create",
            ...(!draft && {
              timing: { scheduledAt: parsed.start, endsAt: parsed.end },
            }),
            question: form.question,
            ticker: form.ticker,
            refreshMinutes: Number(form.refreshMinutes),
            options,
          })
        )
          setForm(blankForm());
      }}
    >
      <div className="line dashboard-actions">
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => {
            setForm({
              ...blankForm(),
              question: "Ко ће бити премијер Републике Србије?",
              ticker: hallInitialTicker,
              options: candidateIds.map((cardId, key) => ({
                key,
                cardId,
                label: "",
              })),
            });
            setNextKey(4);
          }}
        >
          Учитај предлог за премијера
        </Button>
      </div>
      <Field>
        <FieldLabel>Питање</FieldLabel>
        <Input
          value={form.question}
          onChange={(event) => update({ question: event.target.value })}
          maxLength={hallPollTextLimit}
          required
        />
      </Field>
      <Field>
        <FieldLabel>Текст за ЛЦД екран</FieldLabel>
        <Input
          value={form.ticker}
          onChange={(event) => update({ ticker: event.target.value })}
          maxLength={hallPollTextLimit}
          placeholder="Подразумевано се приказује питање"
        />
      </Field>
      <Field>
        <FieldLabel>Пресек гласања (минути)</FieldLabel>
        <Input
          type="number"
          min="1"
          max={hallPollMaxRefreshMinutes}
          step="1"
          required
          value={form.refreshMinutes}
          onChange={(event) => update({ refreshMinutes: event.target.value })}
        />
      </Field>
      {form.options.map((option, index) => (
        <div className="hall-poll-option" key={option.key}>
          <PollOptionFields
            option={option}
            change={(values) => updateOption(option.key, values)}
            title={`Картица ${index + 1}`}
            suffix={` ${index + 1}`}
          />
          <Button
            variant="ghost"
            size="sm"
            disabled={busy || form.options.length <= 2}
            onClick={() =>
              update({
                options: form.options.filter(({ key }) => key !== option.key),
              })
            }
          >
            Уклони кандидата {index + 1}
          </Button>
        </div>
      ))}
      <div className="line dashboard-actions">
        <Button
          variant="outline"
          disabled={busy || form.options.length >= hallPollMaxOptions}
          onClick={() => {
            update({ options: [...form.options, { key: nextKey, label: "" }] });
            setNextKey(nextKey + 1);
          }}
        >
          Додај кандидата
        </Button>
      </div>
      <h3>Време гласања</h3>
      <ScheduleFields
        now={now}
        form={time}
        change={setTime}
        busy={busy || encoding}
      />
      {parsed && parsed.start <= now && <p>Изаберите будући почетак.</p>}
      <div className="line dashboard-actions">
        <Button
          type="submit"
          disabled={busy || encoding || !(parsed?.start > now)}
        >
          Закажи гласање
        </Button>
        <Button
          type="submit"
          value="draft"
          variant="outline"
          disabled={busy || encoding}
        >
          Сачувај нацрт
        </Button>
      </div>
      {photoError && (
        <p className="dashboard-feedback" role="alert">
          {photoError}
        </p>
      )}
    </form>
  );
}

function RoomCards({ poll, published, busy, save }) {
  const [option, setOption] = useState({ label: "" });
  const [encoding, setEncoding] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const visible = poll.options.filter(({ hidden }) => !hidden).length;
  const full = visible >= hallPollMaxOptions;
  const disabled = busy || encoding;
  const usedIds = new Set(
    poll.options
      .filter(({ hidden }) => !hidden)
      .map(({ deputyId, presetId }) => presetId ?? deputyId),
  );
  const command = (operation, args) =>
    save({ operation, pollId: poll.id, revision: poll.revision, ...args });

  async function addCard(event) {
    event.preventDefault();
    if (disabled || full || !option.cardId) return;
    const form = event.currentTarget;
    setPhotoError("");
    setEncoding(true);
    try {
      const hidden = poll.options.find(
        (card) =>
          card.hidden && (card.presetId ?? card.deputyId) === option.cardId,
      );
      const saved = hidden
        ? await command("set-card-visibility", {
            optionId: hidden.id,
            visible: true,
          })
        : await command("add-card", {
            option: await optionPayload(option),
          });
      if (saved) {
        form.reset();
        setOption({ label: "" });
      }
    } catch {
      setPhotoError(photoErrorMessage);
    } finally {
      setEncoding(false);
    }
  }

  return (
    <section aria-label="Картице у просторији" className="hall-poll-form">
      <h3>Картице у просторији</h3>
      {!published && <p>Картице ће се приказати када објавите анкету.</p>}
      {(poll.status === "open" || poll.status === "paused") && (
        <p>
          Уклањање картице зауставља нове гласове за ту опцију. Примљени гласови
          и даље улазе у коначан резултат.
        </p>
      )}
      {visible === 0 && <p>Нема приказаних картица.</p>}
      <ul className="hall-poll-totals">
        {poll.options.map(({ id, label, hidden }) => {
          const action = hidden ? "Врати" : "Уклони";
          return (
            <li key={id}>
              <span>
                {label}
                {hidden && " · Уклоњена"}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={disabled || (hidden && full)}
                focusableWhenDisabled
                aria-label={`${action} картицу ${label}`}
                onClick={() =>
                  command("set-card-visibility", {
                    optionId: id,
                    visible: Boolean(hidden),
                  })
                }
              >
                {action}
              </Button>
            </li>
          );
        })}
      </ul>
      {full && <p>Уклоните једну картицу да бисте додали другу.</p>}
      <form className="hall-poll-form" onSubmit={addCard}>
        <PollOptionFields
          option={option}
          change={(values) =>
            setOption((previous) => ({ ...previous, ...values }))
          }
          title="Картица за додавање"
          usedIds={usedIds}
          disabled={disabled || full}
        />
        <div className="line dashboard-actions">
          <Button type="submit" disabled={disabled || full || !option.cardId}>
            Додај картицу
          </Button>
        </div>
        {photoError && (
          <p className="dashboard-feedback" role="alert">
            {photoError}
          </p>
        )}
      </form>
    </section>
  );
}

function PollPicker({ poll, polls, select, busy, save }) {
  const [editing, setEditing] = useState(false);
  if (editing)
    return (
      <PollQuestionEditor
        value={poll.question}
        busy={busy}
        cancel={() => setEditing(false)}
        save={(question) =>
          save({
            operation: "question",
            pollId: poll.id,
            revision: poll.revision,
            question,
          })
        }
      />
    );
  return (
    <div className="poll-picker">
      <Field>
        <FieldLabel>Анкета</FieldLabel>
        <Select
          value={poll.id}
          onValueChange={select}
          disabled={busy}
          items={polls.map((item) => ({
            value: item.id,
            label: pollLabel(item),
          }))}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            {polls.map((item) => (
              <SelectItem key={item.id} value={item.id}>
                {pollLabel(item)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      <Button
        variant="outline"
        aria-label="Измени питање"
        disabled={busy}
        onClick={() => setEditing(true)}
      >
        Измени
      </Button>
    </div>
  );
}

function PollQuestionEditor({ value, busy, save, cancel }) {
  const [text, setText] = useState(value);
  const trimmed = text.trim();
  const disabled = busy || !trimmed || trimmed === value;
  return (
    <form
      className="hall-poll-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!disabled) void save(trimmed);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !busy) cancel();
      }}
    >
      <Field>
        <FieldLabel>Питање</FieldLabel>
        <Input
          autoFocus
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={hallPollTextLimit}
          disabled={busy}
          required
        />
      </Field>
      <div className="line">
        <Button type="submit" disabled={disabled}>
          Сачувај питање
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={cancel}
        >
          Одустани
        </Button>
      </div>
    </form>
  );
}

function PollSettings({ now, poll, currentId, busy, save }) {
  const [minutes, setMinutes] = useState(String(poll.refreshMinutes));
  const [confirmation, setConfirmation] = useState(null);
  const resetting = confirmation === "reset-votes";
  const [form, setForm] = useState(() => ({
    date: votingDate(poll.scheduledAt ?? now),
    start: poll.scheduledAt ? localTime(poll.scheduledAt) : "18:00",
    end: poll.endsAt ? localTime(poll.endsAt) : "20:00",
  }));
  const parsed = slotFrom(form);
  const published = currentId === poll.id;
  const running = poll.status === "open" || poll.status === "paused";
  const command = (operation, args) =>
    save({ operation, pollId: poll.id, revision: poll.revision, ...args });
  return (
    <div className="hall-poll-form">
      <p>
        {published && poll.status === "draft"
          ? "Картице су приказане · Гласање још није отворено"
          : statusLabel[poll.status]}
      </p>
      {poll.status === "draft" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (parsed?.start > Date.now())
              command("schedule", {
                scheduledAt: parsed.start,
                endsAt: parsed.end,
              });
          }}
        >
          <ScheduleFields now={now} form={form} change={setForm} busy={busy} />
          {parsed && parsed.start <= now && <p>Изаберите будући почетак.</p>}
          {poll.scheduledAt && poll.scheduledAt <= now && (
            <p>
              Термин је прошао. Изаберите нови термин ако је анкета остала у
              нацрту.
            </p>
          )}
          <p>
            Гласање се аутоматски завршава објавом резултата. Ручно отворено
            гласање завршите пре следећег термина.
          </p>
          <div className="line">
            <Button
              type="submit"
              disabled={
                busy ||
                !(parsed?.start > now) ||
                (parsed.start === poll.scheduledAt &&
                  parsed.end === poll.endsAt)
              }
            >
              {poll.scheduledAt ? "Сачувај термин" : "Закажи гласање"}
            </Button>
            {poll.scheduledAt && (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => command("schedule", { scheduledAt: null })}
              >
                Уклони термин
              </Button>
            )}
          </div>
        </form>
      )}
      <div className="line dashboard-actions">
        {poll.status === "finished" && (
          <Button disabled={busy} onClick={() => command("reopen")}>
            Поново отвори гласање
          </Button>
        )}
        {!published && poll.status === "draft" && (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => command("show-candidates")}
          >
            Прикажи картице
          </Button>
        )}
        {poll.status === "draft" && !poll.scheduledAt && (
          <Button disabled={busy} onClick={() => command("open")}>
            Отвори гласање
          </Button>
        )}
        {published && running && (
          <>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                command(poll.status === "open" ? "pause" : "resume")
              }
            >
              {poll.status === "open" ? "Паузирај гласање" : "Настави гласање"}
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => command("publish")}
            >
              Објави пресек сада
            </Button>
            <Button disabled={busy} onClick={() => setConfirmation("finish")}>
              Објави победника и заврши
            </Button>
          </>
        )}
        {poll.status !== "draft" && (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => setConfirmation("reset-votes")}
          >
            Ресетуј гласање
          </Button>
        )}
      </div>
      {poll.status === "finished" && (
        <p>
          Поновно отварање задржава све гласове и ограничења гласања, уклања
          објаву победника и претходни крај термина. Гласање затим завршите
          ручно.
        </p>
      )}
      <details open={poll.status === "finished"}>
        <summary>Резултати</summary>{" "}
        <ul className="hall-poll-totals">
          {poll.options.map((option) => (
            <li key={option.id}>
              <span>
                {option.label}
                {poll.winnerIds.includes(option.id)
                  ? " · Победничка опција"
                  : ""}
              </span>
              <strong>{number.format(option.votes)}</strong>
            </li>
          ))}
        </ul>
        {poll.refreshedAt !== null && (
          <p>
            Последњи пресек · {dateTime.format(poll.refreshedAt)} · српско време
          </p>
        )}
        {poll.nextRefreshAt !== null && (
          <p>
            Следећи пресек · {dateTime.format(poll.nextRefreshAt)} · српско
            време
          </p>
        )}
        {poll.status !== "finished" && (
          <form
            className="hall-poll-form"
            onSubmit={(event) => {
              event.preventDefault();
              void command("refresh-interval", {
                refreshMinutes: Number(minutes),
              });
            }}
          >
            <Field>
              <FieldLabel>Пресек гласања (минути)</FieldLabel>
              <Input
                type="number"
                min="1"
                max={hallPollMaxRefreshMinutes}
                step="1"
                required
                value={minutes}
                onChange={(event) => setMinutes(event.target.value)}
              />
            </Field>
            <Button
              type="submit"
              variant="outline"
              disabled={busy || Number(minutes) === poll.refreshMinutes}
            >
              Сачувај интервал
            </Button>
          </form>
        )}
      </details>
      <Dialog
        open={confirmation !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmation(null);
        }}
      >
        <DialogContent>
          <DialogTitle>
            {resetting ? "Ресетовати гласање?" : "Завршити гласање?"}
          </DialogTitle>
          <DialogDescription>
            {resetting
              ? `Сви гласови у анкети „${poll.question}“ биће трајно обрисани, укључујући необјављене гласове и гласове за уклоњене картице. Ограничење од једног гласа на сат остаје на снази.`
              : "Коначан резултат ће укључити све примљене гласове и приказати исход на ЛЦД екрану."}
          </DialogDescription>
          <div className="line dashboard-actions">
            <DialogClose render={<Button variant="outline" />}>
              Одустани
            </DialogClose>
            <Button
              disabled={busy}
              onClick={async () => {
                if (confirmation && (await command(confirmation)))
                  setConfirmation(null);
              }}
            >
              {resetting ? "Ресетуј гласање" : "Објави и заврши"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function HallPollControls({ room = "hall", serverNow }) {
  const [initialNow] = useState(Date.now);
  const now = serverNow ?? initialNow;
  const office = room === "office";
  const sectionId = office ? "office-polls" : "hall-polls";
  const listEndpoint = office ? endpoint + "?room=office" : endpoint;
  const [state, setState] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const request = new AbortController();
    fetch(listEndpoint, { signal: request.signal })
      .then(async (response) => {
        if (!response.ok) throw Error();
        setState(await response.json());
      })
      .catch(() => {
        if (!request.signal.aborted)
          setMessage("Анкете тренутно није могуће учитати.");
      });
    return () => request.abort();
  }, [listEndpoint]);

  const poll =
    state?.polls.find(({ id }) => id === (selectedId ?? state.currentId)) ??
    state?.polls[0];
  useEffect(() => {
    if (!state || busy) return;
    const now = Date.now();
    const boundary = state.polls
      .flatMap((p) => [
        p.scheduledAt,
        p.status === "finished" ? undefined : p.endsAt,
      ])
      .filter((t) => t > now)
      .sort((a, b) => a - b)[0];
    const timer = setTimeout(
      async () => {
        try {
          const r = await fetch(listEndpoint, { cache: "no-store" });
          if (!r.ok) throw Error();
          const latest = await r.json();
          setState((old) => (old === state ? latest : old));
        } catch {
          setMessage("Проверите везу и освежите страницу.");
          setState((old) => (old === state ? { ...old } : old));
        }
      },
      boundary ? Math.min(30000, boundary - now + 1000) : 30000,
    );
    return () => clearTimeout(timer);
  }, [state, busy, listEndpoint]);
  const items = (state?.polls ?? [])
    .filter(
      (p) =>
        p.scheduledAt > now ||
        (["open", "paused"].includes(p.status) && p.endsAt),
    )
    .map((p) => ({
      id: p.id,
      title: p.question,
      start: p.scheduledAt ?? p.openedAt ?? now,
      end: p.endsAt,
      paused: p.status === "paused",
      running: p.status !== "draft",
      revision: p.revision,
    }));
  async function save(command) {
    if (busy) return false;
    setBusy(true);
    setMessage("");
    const cardChange =
      command.operation === "add-card" ||
      command.operation === "set-card-visibility";
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...command, ...(office && { room }) }),
      });
      if (response.status === 409) {
        const latest = await fetch(listEndpoint);
        if (latest.ok) setState(await latest.json());
        setMessage(
          cardChange
            ? "Анкета је у међувремену промењена. Проверите картице и покушајте поново."
            : "Проверите да ли се термини преклапају, да ли је друга анкета отворена или је анкета у међувремену промењена.",
        );
        return false;
      }
      if (!response.ok) {
        setMessage(
          response.status === 400
            ? cardChange
              ? "Проверите да ли је картица већ у анкети и има ли места за њу."
              : "Проверите питање, опције и интервал."
            : "Промену тренутно није могуће сачувати.",
        );
        return false;
      }
      const data = await response.json();
      setState(data);
      if (command.operation === "create") {
        setSelectedId(data.polls[0]?.id ?? null);
        setCreating(false);
      }
      setMessage(
        cardChange
          ? command.operation === "add-card" || command.visible
            ? "Картица је додата."
            : "Картица је уклоњена."
          : command.operation === "reset-votes"
            ? "Гласање је ресетовано."
            : command.timing
              ? "Гласање је заказано."
              : "Промена је сачувана.",
      );
      return true;
    } catch {
      setMessage("Веза је прекинута. Покушајте поново.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      id={sectionId}
      aria-labelledby={sectionId + "-title"}
      className="dashboard-card dashboard-control"
    >
      <h2 id={sectionId + "-title"}>Анкете</h2>
      {state && (
        <>
          <Calendar
            now={now}
            items={items}
            busy={busy}
            edit={(item) => {
              setCreating(false);
              setSelectedId(item.id);
            }}
            remove={(item) =>
              save({
                operation: "schedule",
                pollId: item.id,
                revision: item.revision,
                scheduledAt: null,
              })
            }
          />
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => setCreating(!creating)}
            aria-expanded={creating}
          >
            {creating ? "Затвори образац" : "Нова анкета"}
          </Button>
          {creating && <PollForm now={now} busy={busy} create={save} />}
          {!creating && poll && (
            <>
              <PollPicker
                key={"picker:" + poll.id + ":" + poll.revision}
                poll={poll}
                polls={state.polls}
                select={setSelectedId}
                busy={busy}
                save={save}
              />
              <RoomCards
                key={poll.id}
                poll={poll}
                published={poll.id === state.currentId}
                busy={busy}
                save={save}
              />
              <PollSettings
                now={now}
                key={poll.id + ":" + poll.revision}
                poll={poll}
                currentId={state.currentId}
                busy={busy}
                save={save}
              />
            </>
          )}
        </>
      )}
      <p className="dashboard-feedback" role="status">
        {message}
      </p>
    </section>
  );
}
