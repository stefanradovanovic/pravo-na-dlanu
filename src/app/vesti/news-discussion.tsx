import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  ArrowDown,
  ArrowUp,
  MessageCircle,
  SmilePlus,
  Trash2,
} from "lucide-react";
import { newsReactions } from "@/lib/news-reactions.mjs";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "@/components/ui/popover";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";

type Reaction = keyof typeof newsReactions;
const kinds = Object.keys(newsReactions) as Reaction[];

function ReactionIcon({ icon }: { icon: string }) {
  return icon.startsWith("/") ? (
    <span className="news-reaction-icon">
      <Image
        unoptimized
        src={icon}
        alt=""
        className="news-sticker"
        width={48}
        height={48}
      />
    </span>
  ) : (
    <span className="news-reaction-icon news-emoji" aria-hidden="true">
      {icon}
    </span>
  );
}
const cooldownKey = "vesti-next-comment";

function startCooldown(seconds: number) {
  localStorage.setItem(cooldownKey, String(Date.now() + seconds * 1000));
  window.dispatchEvent(new Event(cooldownKey));
}

function useCommentWait(expanded: boolean) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!expanded) return;
    let timer: number | undefined;
    function sync() {
      window.clearTimeout(timer);
      let deadline = 0;
      try {
        deadline = Number(localStorage.getItem(cooldownKey)) || 0;
      } catch {
        // The server still enforces the limit.
      }
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSeconds(left);
      if (left) timer = window.setTimeout(sync, 1000);
    }
    sync();
    window.addEventListener(cooldownKey, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(cooldownKey, sync);
      window.removeEventListener("storage", sync);
    };
  }, [expanded]);
  return seconds;
}

function ReactionPicker({
  story,
  mine,
  choose,
  busy,
}: {
  story: string;
  mine?: Reaction | null;
  choose: (kind: Reaction) => void;
  busy: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className={buttonVariants({
          variant: "ghost",
          size: "icon-xs",
          className: "news-discussion-action",
        })}
        aria-label="Још реакција"
        data-reacted={!!mine || undefined}
        title={mine ? "Већ сте реаговали" : "Још реакција"}
      >
        <SmilePlus />
      </PopoverTrigger>
      <PopoverContent
        data-reaction-story={story}
        side="top"
        sideOffset={6}
        aria-label="Изаберите реакцију"
        className="news-reaction-picker"
      >
        {kinds.map((kind) => {
          const [icon, label] = newsReactions[kind];
          return (
            <Button
              key={kind}
              size="icon-sm"
              variant="ghost"
              title={label + " · Реакција се не може променити"}
              aria-label={label}
              aria-pressed={mine === kind}
              disabled={busy || !!mine}
              onClick={() => {
                setOpen(false);
                choose(kind);
              }}
            >
              <ReactionIcon icon={icon} />
            </Button>
          );
        })}
      </PopoverContent>
    </Popover>
  );
}
type Vote = -1 | 0 | 1;
type Discussion = {
  total: number;
  counts: Record<Reaction, number>;
  mine: Reaction | null;
  comments?: {
    id: number;
    body: string;
    nickname: string;
    created: number;
    own: number;
    score: number;
    vote: Vote;
  }[];
};
const endpoint =
  process.env.NODE_ENV === "development"
    ? "http://127.0.0.1:8787/discussion"
    : "https://pnd-vesti-editor.almostlogical-stefan.workers.dev/discussion";
const timestamp = new Intl.DateTimeFormat("sr-Cyrl-RS", {
  timeZone: "Europe/Belgrade",
  dateStyle: "medium",
  timeStyle: "short",
});

// The archive can contain thousands of rows. Batch only those near the viewport.
const listeners = new WeakMap<Element, (summary: Discussion) => void>();
let observer: IntersectionObserver | undefined;

async function loadTotals(rows: Element[]) {
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      body: JSON.stringify({
        action: "totals",
        token: localStorage.getItem("vesti-discussion"),
        stories: rows.map((row) => row.id),
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) return;
    const totals = await response.json();
    for (const row of rows) {
      if (Number.isInteger(totals[row.id]?.total))
        listeners.get(row)?.(totals[row.id]);
    }
  } catch {
    // Leave the count blank when offline. Opening the panel also fetches it.
  }
}

export function useNewsDiscussion(
  story: string,
  setStoryOpen: (open: boolean) => void,
) {
  const [expanded, setExpanded] = useState(false);
  const row = useRef<HTMLElement>(null);
  const [data, setData] = useState<Discussion>();
  useEffect(() => {
    const element = row.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    observer ??= new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .map((entry) => entry.target);
        for (const item of visible) observer?.unobserve(item);
        for (let i = 0; i < visible.length; i += 25)
          void loadTotals(visible.slice(i, i + 25));
      },
      { rootMargin: "200px" },
    );
    // An opened panel may already have received a more recent total.
    listeners.set(element, (summary) =>
      setData((current) => current ?? summary),
    );
    observer.observe(element);
    return () => {
      observer?.unobserve(element);
      listeners.delete(element);
    };
  }, []);
  const [draft, onDraft] = useState("");
  const [writing, setWriting] = useState(false);
  const composer = useRef<HTMLFormElement>(null);
  const writeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!writing) return;
    function dismiss(event: MouseEvent) {
      if (
        writeButton.current &&
        event.composedPath().includes(writeButton.current)
      )
        return;
      if (composer.current && !event.composedPath().includes(composer.current))
        setWriting(false);
    }
    document.addEventListener("click", dismiss, true);
    return () => document.removeEventListener("click", dismiss, true);
  }, [writing]);
  const [nickname, setNickname] = useState<string>();
  const wait = useCommentWait(expanded);
  const [busy, setBusy] = useState(false);
  const updating = useRef(false);
  const [error, setError] = useState("");
  function onToggle(open: boolean) {
    setExpanded(open);
    if (!open) setWriting(false);
    if (!open || updating.current) return;
    try {
      const saved = localStorage.getItem("vesti-nickname") ?? "";
      setNickname((current) => current ?? saved);
    } catch {
      setNickname("");
    }
    setBusy(true);
    setError("");
  }
  useEffect(() => {
    if (!expanded || updating.current) return;
    let active = true;
    request(story, "read")
      .then((result) => {
        if (active) {
          setData(result);
        }
      })
      .catch(() => {
        if (active) setError("Коментари тренутно нису доступни.");
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
      if (!updating.current) setBusy(false);
    };
  }, [story, expanded]);

  async function update(
    action: "comment" | "react" | "delete" | "vote",
    value?: string | number | { id: number; direction: Vote },
  ) {
    if (busy || updating.current || (action === "react" && data?.mine)) return;
    updating.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await request(
        story,
        action,
        value,
        action === "comment" ? nickname?.trim() : undefined,
      );
      setData(result);
      if (action === "react" && expanded && result.mine) setStoryOpen(false);

      if (action === "comment") {
        onDraft("");
        setWriting(false);
        startCooldown(60);
        localStorage.setItem("vesti-nickname", nickname?.trim() ?? "");
      }
    } catch (e) {
      if (e instanceof Error && e.message === "cooldown") return;
      setError(
        e instanceof Error && e.message === "429"
          ? "Сачекајте минут пре следеће измене."
          : "Захтев није потврђен. Поново отворите вест и проверите измену.",
      );
    } finally {
      updating.current = false;
      setBusy(false);
    }
  }
  const writeAction = expanded && (
    <Button
      variant="outline"
      size="xs"
      ref={writeButton}
      aria-expanded={writing}
      disabled={!data?.comments}
      onClick={() => setWriting(!writing)}
    >
      {draft && !writing ? "Настави коментар" : "Коментариши"}
    </Button>
  );
  const picker = (
    <ReactionPicker
      story={story}
      mine={data?.mine}
      busy={busy || !data}
      choose={(kind) => update("react", kind)}
    />
  );
  const posted = kinds.filter((kind) => (data?.counts?.[kind] ?? 0) > 0);
  const controls = (
    <section
      className="news-discussion"
      data-expanded={expanded || undefined}
      aria-label="Коментари и реакције"
      aria-busy={busy}
    >
      {expanded ? (
        <div className="news-discussion-row news-detail-bar">
          {writeAction}
          {picker}
        </div>
      ) : (
        <div className="news-discussion-row" role="group" aria-label="Реакције">
          <Button
            variant="ghost"
            size="xs"
            className="news-discussion-action news-comment-link"
            title="Коментари"
            aria-label={`Коментари ${data?.total ?? ""}`.trim()}
            aria-expanded={false}
            onClick={() => setStoryOpen(true)}
          >
            <MessageCircle aria-hidden="true" />
            <span className="news-comment-total">{data?.total}</span>
          </Button>
          {picker}
          {posted.map((kind) => {
            const [icon, label] = newsReactions[kind];
            const count = data?.counts?.[kind];
            return (
              <Button
                key={kind}
                size="xs"
                variant="ghost"
                aria-pressed={data?.mine === kind}
                title={
                  label +
                  (data?.mine
                    ? " · Већ сте реаговали"
                    : " · Реакција се не може променити")
                }
                aria-label={label + " · " + count}
                disabled={busy || !data || !!data.mine}
                data-locked={!!data?.mine || undefined}
                onClick={() => update("react", kind)}
              >
                <ReactionIcon icon={icon} />
                <strong>{count}</strong>
              </Button>
            );
          })}
        </div>
      )}
      {error && <small role="alert">{error}</small>}
      {expanded && data?.comments && (
        <>
          {writing && (
            <form
              ref={composer}
              onSubmit={(e) => {
                e.preventDefault();
                if (!wait && draft.trim()) void update("comment", draft.trim());
              }}
            >
              <Input
                aria-label="Надимак"
                placeholder="Надимак (опционо)"
                autoComplete="nickname"
                maxLength={30}
                value={nickname ?? ""}
                readOnly={busy}
                onChange={(e) => setNickname(e.currentTarget.value)}
              />
              <Textarea
                aria-label="Ваш коментар"
                placeholder="Напишите коментар…"
                rows={3}
                autoResize
                maxLength={500}
                value={draft}
                readOnly={busy}
                onChange={(e) => onDraft(e.currentTarget.value)}
              />
              <div className="news-discussion-row">
                <Button
                  variant="ghost"
                  type="button"
                  size="xs"
                  onClick={() => setWriting(false)}
                >
                  Сакриј
                </Button>
                <span>{draft.length}/500</span>
                <Button
                  size="xs"
                  type="submit"
                  disabled={busy || !!wait || !draft.trim()}
                >
                  Објави
                </Button>
              </div>
            </form>
          )}
          {wait > 0 && <small>Следећи коментар за {wait} с.</small>}

          {data.total > 50 && <small>Последњих 50 коментара</small>}
          {data.comments.map((comment) => (
            <div
              className="news-comment"
              key={comment.id}
              data-own={!!comment.own || undefined}
            >
              <div
                className="news-votes"
                role="group"
                aria-label={`Гласови за коментар · ${comment.nickname || "Читалац"} · ${comment.body.slice(0, 60)}`}
              >
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label="Глас за"
                  title={
                    comment.own
                      ? "Не можете гласати за свој коментар"
                      : comment.vote === 1
                        ? "Уклони глас"
                        : "Глас за"
                  }
                  aria-pressed={comment.vote === 1}
                  disabled={busy || !!comment.own}
                  onClick={() =>
                    update("vote", {
                      id: comment.id,
                      direction: comment.vote === 1 ? 0 : 1,
                    })
                  }
                >
                  <ArrowUp strokeWidth={comment.vote === 1 ? 3 : 2} />
                </Button>
                <span aria-live="polite">{comment.score ?? 0}</span>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label="Глас против"
                  title={
                    comment.own
                      ? "Не можете гласати за свој коментар"
                      : comment.vote === -1
                        ? "Уклони глас"
                        : "Глас против"
                  }
                  aria-pressed={comment.vote === -1}
                  disabled={busy || !!comment.own}
                  onClick={() =>
                    update("vote", {
                      id: comment.id,
                      direction: comment.vote === -1 ? 0 : -1,
                    })
                  }
                >
                  <ArrowDown strokeWidth={comment.vote === -1 ? 3 : 2} />
                </Button>
              </div>
              <div className="news-bubble">
                <div className="news-discussion-row">
                  <strong>
                    <bdi>{comment.nickname || "Читалац"}</bdi>
                    {!!comment.own && " · Ви"}
                  </strong>
                  <time
                    dateTime={new Date(comment.created).toISOString()}
                    title="српско време"
                  >
                    {timestamp.format(comment.created)}
                  </time>
                  {!!comment.own && (
                    <Button
                      size="icon-xs"
                      title="Обриши коментар"
                      aria-label="Обриши коментар"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => update("delete", comment.id)}
                    >
                      <Trash2 />
                    </Button>
                  )}
                </div>
                <p>{comment.body}</p>
              </div>
            </div>
          ))}
        </>
      )}
    </section>
  );
  return { row, controls, expanded, onToggle };
}

async function request(
  story: string,
  action: string,
  value?: unknown,
  nickname?: string,
): Promise<Discussion> {
  const key = "vesti-discussion";
  let token = localStorage.getItem(key);
  if (!token) {
    token = crypto.randomUUID();
    localStorage.setItem(key, token);
  }
  const response = await fetch(endpoint, {
    method: "POST",
    body: JSON.stringify({ story, token, action, value, nickname }),
    signal: AbortSignal.timeout(12000),
  });
  const retry = Number(response.headers.get("Retry-After"));
  if (response.status === 429 && action === "comment" && retry > 0) {
    startCooldown(retry);
    throw new Error("cooldown");
  }
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}
