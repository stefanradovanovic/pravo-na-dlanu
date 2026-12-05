import { useEffect, useState } from "react";
import { members } from "../content/assembly-directory.json";
import {
  hallInitialTicker,
  hallPollDefaultRefreshMinutes,
  hallPollMaxOptions,
  hallPollMaxRefreshMinutes,
  hallPollTextLimit,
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

const endpoint = "/admin/analitika/hall-polls";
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

function PollForm({ busy, create }) {
  const [form, setForm] = useState(blankForm);
  const [nextKey, setNextKey] = useState(2);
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
        if (
          await create({
            operation: "create",
            question: form.question,
            ticker: form.ticker,
            refreshMinutes: Number(form.refreshMinutes),
            options: form.options.map(({ label, deputyId }) => ({
              label,
              ...(deputyId && { deputyId }),
            })),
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
              options: candidateIds.map((deputyId, key) => ({
                key,
                deputyId,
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
      {form.options.map(({ key, label, deputyId }, index) => (
        <div className="hall-poll-option" key={key}>
          <Field>
            <FieldLabel>Опција {index + 1}</FieldLabel>
            <Select
              value={deputyId ?? "text"}
              onValueChange={(value) =>
                updateOption(key, {
                  deputyId: value === "text" ? undefined : (value ?? undefined),
                })
              }
              items={[
                { value: "text", label: "Текстуална опција" },
                ...deputyOptions,
              ]}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectItem value="text">Текстуална опција</SelectItem>
                {deputyOptions.map(({ value, label: name }) => (
                  <SelectItem key={value} value={value}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          {!deputyId && (
            <Field>
              <FieldLabel>Назив опције {index + 1}</FieldLabel>
              <Input
                value={label}
                onChange={(event) =>
                  updateOption(key, { label: event.target.value })
                }
                required
                maxLength={85}
              />
            </Field>
          )}
          <Button
            variant="ghost"
            size="sm"
            disabled={busy || form.options.length <= 2}
            onClick={() =>
              update({
                options: form.options.filter((option) => option.key !== key),
              })
            }
          >
            Уклони опцију {index + 1}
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
          Додај опцију
        </Button>
        <Button type="submit" disabled={busy}>
          Сачувај нацрт
        </Button>
      </div>
    </form>
  );
}

function PollSettings({ poll, currentId, busy, save }) {
  const [ticker, setTicker] = useState(poll.ticker);
  const [minutes, setMinutes] = useState(String(poll.refreshMinutes));
  const [confirmFinish, setConfirmFinish] = useState(false);
  const published = currentId === poll.id;
  const running = poll.status === "open" || poll.status === "paused";
  const command = (operation, args) =>
    save({ operation, pollId: poll.id, revision: poll.revision, ...args });
  return (
    <div className="hall-poll-form">
      <h3>{poll.question}</h3>
      <p>{statusLabel[poll.status]}</p>
      <ul className="hall-poll-totals">
        {poll.options.map((option) => (
          <li key={option.id}>
            <span>
              {option.label}
              {poll.winnerIds.includes(option.id) ? " · Победничка опција" : ""}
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
          Следећи пресек · {dateTime.format(poll.nextRefreshAt)} · српско време
        </p>
      )}
      <form
        className="hall-poll-form"
        onSubmit={(event) => {
          event.preventDefault();
          void command("ticker", { ticker });
        }}
      >
        <Field>
          <FieldLabel>Текст за ЛЦД екран</FieldLabel>
          <Input
            value={ticker}
            onChange={(event) => setTicker(event.target.value)}
            maxLength={hallPollTextLimit}
            required
          />
        </Field>
        <Button
          type="submit"
          variant="outline"
          disabled={busy || !ticker.trim() || ticker.trim() === poll.ticker}
        >
          Сачувај текст
        </Button>
      </form>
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
      <div className="line dashboard-actions">
        {poll.status === "draft" && (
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
            <Button disabled={busy} onClick={() => setConfirmFinish(true)}>
              Објави победника и заврши
            </Button>
          </>
        )}
      </div>
      <Dialog open={confirmFinish} onOpenChange={setConfirmFinish}>
        <DialogContent>
          <DialogTitle>Завршити гласање?</DialogTitle>
          <DialogDescription>
            Коначан резултат ће укључити све примљене гласове и приказати исход
            на ЛЦД екрану.
          </DialogDescription>
          <div className="line dashboard-actions">
            <DialogClose render={<Button variant="outline" />}>
              Одустани
            </DialogClose>
            <Button
              disabled={busy}
              onClick={async () => {
                if (await command("finish")) setConfirmFinish(false);
              }}
            >
              Објави и заврши
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function HallPollControls() {
  const [state, setState] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const request = new AbortController();
    fetch(endpoint, { signal: request.signal })
      .then(async (response) => {
        if (!response.ok) throw Error();
        setState(await response.json());
      })
      .catch(() => {
        if (!request.signal.aborted)
          setMessage("Анкете тренутно није могуће учитати.");
      });
    return () => request.abort();
  }, []);

  const poll =
    state?.polls.find(({ id }) => id === (selectedId ?? state.currentId)) ??
    state?.polls[0];
  async function save(command) {
    if (busy) return false;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(command),
      });
      if (response.status === 409) {
        const latest = await fetch(endpoint);
        if (latest.ok) setState(await latest.json());
        setMessage(
          "Анкета је у међувремену промењена или је друга анкета још отворена.",
        );
        return false;
      }
      if (!response.ok) {
        setMessage(
          response.status === 400
            ? "Проверите питање, опције и интервал."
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
      setMessage("Промена је сачувана.");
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
      id="hall-polls"
      aria-labelledby="hall-polls-title"
      className="dashboard-card dashboard-control"
    >
      <h2 id="hall-polls-title">Анкете у Централном холу</h2>
      {state && (
        <>
          <Button
            variant="outline"
            onClick={() => setCreating(!creating)}
            aria-expanded={creating}
          >
            {creating ? "Затвори образац" : "Нова анкета"}
          </Button>
          {creating && <PollForm busy={busy} create={save} />}
          {poll && (
            <>
              <Field>
                <FieldLabel>Анкета</FieldLabel>
                <Select
                  value={poll.id}
                  onValueChange={setSelectedId}
                  items={state.polls.map(({ id, question }) => ({
                    value: id,
                    label: question,
                  }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {state.polls.map(({ id, question }) => (
                      <SelectItem key={id} value={id}>
                        {question}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <PollSettings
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
