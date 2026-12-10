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

const allDeputies = { value: "all", label: "Сви посланици" };
const deputyNames = new Map(members.map(({ id, name }) => [id, name]));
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
  const showAllDeputies = memberId === allDeputies.value;

  useEffect(() => {
    const controller = new AbortController();
    let retryTimer;
    const params = new URLSearchParams();
    if (!showAllDeputies) params.set("deputy", memberId);
    if (request.before) params.set("before", request.before);

    async function load() {
      try {
        const response = await fetch(
          `/admin/analitika/deputy-messages${params.size ? "?" + params : ""}`,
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
        if (result.indexing) {
          retryTimer = window.setTimeout(load, 300);
          return;
        }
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
    return () => {
      controller.abort();
      window.clearTimeout(retryTimer);
    };
  }, [memberId, request, showAllDeputies]);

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
      {page?.messages.length > 0 ? (
        <ul
          className="dashboard-deputy-messages"
          role="list"
          aria-label="Сачуване поруке"
        >
          {page.messages.map(
            ({ id, memberId: recipient, nickname, text, sentAt }, index) => (
              <li className="dashboard-inset" key={`${id}:${index}`}>
                <header className="line">
                  {showAllDeputies ? (
                    <>
                      <strong>
                        {deputyNames.get(recipient) ?? `Посланик ${recipient}`}
                      </strong>
                      <span>Од {nickname ?? deputyMessageGuestNickname}</span>
                    </>
                  ) : (
                    <strong>{nickname ?? deputyMessageGuestNickname}</strong>
                  )}
                  <time dateTime={new Date(sentAt).toISOString()}>
                    {messageTime.format(sentAt)}
                  </time>
                </header>
                <p>{text}</p>
              </li>
            ),
          )}
        </ul>
      ) : page ? (
        <p role="status">
          {showAllDeputies
            ? "Нема сачуваних порука."
            : "Нема сачуваних порука за овог посланика."}
        </p>
      ) : null}
      {page?.next && (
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
  const [memberId, setMemberId] = useState(allDeputies.value);
  const tokens = normalizePersonName(search).split(" ").filter(Boolean);
  const results = deputyOptions.filter(({ search }) =>
    tokens.every((token) => search.includes(token)),
  );
  const inboxOptions = [allDeputies, ...results];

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
            items={inboxOptions}
            itemToLabel={(id) =>
              id === allDeputies.value
                ? allDeputies.label
                : (deputyNames.get(id) ?? id)
            }
            onValueChange={(id) => setMemberId(id ?? allDeputies.value)}
          >
            <SelectTrigger aria-label="Посланик">
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              {inboxOptions.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {!results.length && <p role="status">Нема пронађених посланика.</p>}
        <SavedMessages key={memberId} memberId={memberId} />
      </section>
    </div>
  );
}
