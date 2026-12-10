import { useEffect, useState } from "react";
import { members } from "../content/assembly-directory.json";
import { Button } from "../src/components/ui/button";
import { Field, FieldLabel } from "../src/components/ui/field";
import { Input } from "../src/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../src/components/ui/select";
import { deputyMessageGuestNickname } from "../src/lib/deputy-messages";
import { normalizePersonName } from "../src/lib/search";

const deputyOptions = members
  .map(({ id, name }) => ({
    value: id,
    label: name,
    search: normalizePersonName(name),
  }))
  .sort((a, b) => a.label.localeCompare(b.label, "sr-Cyrl"));
const messageTime = new Intl.DateTimeFormat("sr-Cyrl-RS", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Belgrade",
});

function SavedMessages({ memberId }) {
  const [request, setRequest] = useState({ before: null });
  const [page, setPage] = useState(null);
  const [status, setStatus] = useState("loading");

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ deputy: memberId });
    if (request.before) params.set("before", request.before);

    async function load() {
      try {
        const response = await fetch(
          `/admin/analitika/deputy-messages?${params}`,
          {
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(10000),
            ]),
          },
        );
        if (!response.ok) throw Error();
        const result = await response.json();
        if (controller.signal.aborted) return;
        setPage((current) => ({
          ...result,
          messages: request.before
            ? [...current.messages, ...result.messages]
            : result.messages,
        }));
        setStatus("loaded");
      } catch {
        if (!controller.signal.aborted) setStatus("error");
      }
    }

    void load();
    return () => controller.abort();
  }, [memberId, request]);

  function loadPage(before = null) {
    setStatus("loading");
    setRequest({ before });
  }

  return (
    <>
      <div className="line">
        <Button
          size="sm"
          variant="outline"
          onClick={() => loadPage()}
          disabled={status === "loading"}
        >
          Освежи поруке
        </Button>
        {status === "loading" && <p role="status">Учитавање порука…</p>}
        {status === "error" && (
          <p role="alert">Поруке нису учитане. Покушајте поново.</p>
        )}
      </div>
      {page?.indexing && (
        <p role="status">
          Припрема се приказ старијих порука. Освежите поруке за наставак.
        </p>
      )}
      {page?.messages.length > 0 ? (
        <ul
          className="dashboard-deputy-messages"
          role="list"
          aria-label="Сачуване поруке"
        >
          {page.messages.map(({ id, nickname, text, sentAt }, index) => (
            <li className="dashboard-inset" key={`${id}:${index}`}>
              <header className="line">
                <strong>{nickname ?? deputyMessageGuestNickname}</strong>
                <time dateTime={new Date(sentAt).toISOString()}>
                  {messageTime.format(sentAt)}
                </time>
              </header>
              <p>{text}</p>
            </li>
          ))}
        </ul>
      ) : page && !page.indexing ? (
        <p role="status">Нема сачуваних порука за овог посланика.</p>
      ) : null}
      {page?.next && !page.indexing && (
        <div className="line">
          <Button
            size="sm"
            onClick={() => loadPage(page.next)}
            disabled={status === "loading"}
          >
            Старије поруке
          </Button>
        </div>
      )}
    </>
  );
}

export function DeputyInbox() {
  const [search, setSearch] = useState("");
  const [memberId, setMemberId] = useState(null);
  const tokens = normalizePersonName(search).split(" ").filter(Boolean);
  const results = deputyOptions.filter(({ search }) =>
    tokens.every((token) => search.includes(token)),
  );

  return (
    <div className="dashboard-controls">
      <section
        id="deputy-messages"
        className="dashboard-card dashboard-control"
        aria-labelledby="deputy-inbox-title"
      >
        <h2 id="deputy-inbox-title">Поруке посланицима</h2>
        <div className="dashboard-deputy-picker">
          <Field>
            <FieldLabel>Претрага посланика</FieldLabel>
            <Input value={search} onValueChange={(value) => setSearch(value)} />
          </Field>
          <Select
            value={memberId}
            items={deputyOptions}
            onValueChange={(id) => setMemberId(id)}
          >
            <SelectTrigger aria-label="Посланик" disabled={!results.length}>
              <SelectValue placeholder="Изаберите посланика" />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              {results.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {!results.length && <p role="status">Нема пронађених посланика.</p>}
        {memberId && <SavedMessages key={memberId} memberId={memberId} />}
      </section>
    </div>
  );
}
