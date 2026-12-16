import { Button } from "../src/components/ui/button";
import { Field, FieldLabel } from "../src/components/ui/field";
import { Input } from "../src/components/ui/input";
import { TimeInput } from "../src/components/ui/time-input";
import {
  votingDate,
  votingMidnight,
  belgradeTimeAsUtc,
} from "../src/lib/assembly-voting-week";
import { clock, windows, validSchedule } from "../src/lib/live-voting";

export const localTime = (t) =>
  clock(Math.floor((belgradeTimeAsUtc(t) % 86400000) / 60000));
export function hoursFrom(form) {
  const minutes = (value) =>
    value ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3)) : NaN;
  return {
    start: minutes(form.start),
    end: form.end === "00:00" ? 1440 : minutes(form.end),
  };
}
export function slotFrom(form) {
  const slot = {
    ...hoursFrom(form),
    on: votingMidnight(form.date),
    paused: false,
  };
  if (!validSchedule(slot)) return null;
  const ranges = windows(slot, slot.on);
  if (ranges.length !== 1) return null;
  const { start, end } = ranges[0];
  if (localTime(start) !== form.start || localTime(end) !== form.end)
    return null;
  return { slot, start, end };
}
export function ScheduleFields({ form, change, busy, now }) {
  const update = (key, value) => change({ ...form, [key]: value });
  const invalid =
    !!form.start &&
    !!form.end &&
    (form.days
      ? !validSchedule({ ...hoursFrom(form), on: 0, paused: false })
      : !slotFrom(form));
  return (
    <>
      {!form.days && (
        <Field>
          <FieldLabel>Датум гласања</FieldLabel>
          <Input
            type="date"
            required
            disabled={busy}
            min={votingDate(now)}
            value={form.date}
            onValueChange={(value) => update("date", value)}
          />
        </Field>
      )}
      <div className="dashboard-field-pair">
        {["start", "end"].map((key) => (
          <Field key={key}>
            <FieldLabel>{key === "start" ? "Почетак" : "Крај"}</FieldLabel>
            <TimeInput
              hourCycle={24}
              locale="sr-Cyrl-RS"
              required
              disabled={busy}
              value={form[key]}
              aria-invalid={key === "end" && invalid ? true : undefined}
              onValueChange={(v) => update(key, v)}
            />
          </Field>
        ))}
      </div>
      <p data-invalid={invalid || undefined}>
        {invalid
          ? "Изаберите важећи термин у ком је крај после почетка."
          : "Српско време · 00:00 означава поноћ на крају дана."}
      </p>
    </>
  );
}
export const date = new Intl.DateTimeFormat("sr-Cyrl-RS", {
  timeZone: "Europe/Belgrade",
  dateStyle: "medium",
});
export function Calendar({ items, busy, edit, remove, now }) {
  return (
    <section className="room-calendar">
      <h3>Распоред гласања</h3>
      {items.length > 0 && <p>Српско време</p>}
      {!items.length && <p>Нема заказаних гласања.</p>}
      {[...items]
        .sort((a, b) => a.start - b.start)
        .map((item) => (
          <div className="calendar-row" key={item.id}>
            <div>
              <strong>{item.title}</strong>
              <p>
                {item.paused
                  ? "Паузирано · "
                  : item.start <= now
                    ? "У току · "
                    : ""}
                {date.format(item.start)} · {localTime(item.start)}–
                {item.end ? localTime(item.end) : "ручни крај"}
              </p>
            </div>
            <div className="line">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => edit(item)}
              >
                {item.running ? "Прикажи" : "Измени"}
              </Button>
              {!item.running && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => remove(item)}
                >
                  Уклони
                </Button>
              )}
            </div>
          </div>
        ))}
    </section>
  );
}
