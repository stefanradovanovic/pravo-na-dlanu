"use client";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type RefObject,
} from "react";
import {
  Eye,
  EyeOff,
  MessageCircle,
  Send,
  ShieldCheck,
  Smile,
  Pin,
} from "lucide-react";
import dynamic from "next/dynamic";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import {
  cardHeight,
  cardShieldBottom,
} from "@/app/institucije/skupstina/deputy-card";
import {
  assemblyChatHistoryLimit,
  assemblyChatMessageMaxLength,
  assemblyChatNicknameMaxLength,
  assemblyChatNicknameStorageKey,
  assemblyChatRestoreMaxLength,
  assemblyChatTimeoutMinutes,
  readAssemblyChatNickname,
} from "@/lib/assembly-chat";
import "./chat.css";
type Message = {
  id: number;
  name: string;
  body: string;
  at: number;
  displayTime?: string | null;
  admin: number;
  own?: number;
};
type Limit = {
  guest: string;
  name: string;
  until: number;
  kind: "ban" | "mute";
};
const mobileChat = "(max-width: 700px), (pointer: coarse)";
const minimumKeyboardHeight = 80;
const rulesDuration = 5_000;
const rulesStorageKey = "assembly-chat-rules-seen";
let rulesSeen = false;
const moderatorName = "Админ";
function messageAuthor(message: Message) {
  return message.admin ? moderatorName : message.name;
}
const ChatEmojiPicker = dynamic(() => import("./chat-emoji-picker"), {
  loading: () => <p role="status">Учитавање емоџија…</p>,
});
const time = new Intl.DateTimeFormat("sr-Cyrl", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Belgrade",
});
function host() {
  return location.hostname === "127.0.0.1"
    ? "http://127.0.0.1:8787"
    : "https://pravonadlanu.com";
}

function ChatRules() {
  const [visible, setVisible] = useState(() => {
    if (rulesSeen) return false;
    try {
      return localStorage.getItem(rulesStorageKey) === null;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    if (!visible) return;
    rulesSeen = true;
    try {
      localStorage.setItem(rulesStorageKey, "1");
    } catch {
      // Keep the in-memory flag when the browser blocks storage.
    }
    const timer = window.setTimeout(() => setVisible(false), rulesDuration);
    return () => window.clearTimeout(timer);
  }, [visible]);

  return visible ? (
    <p className="chat-rules">
      <Pin size={14} aria-hidden="true" />
      Поштујте друге учеснике. Без псовки, увреда и узнемиравања.
    </p>
  ) : null;
}

export function AssemblyChat({
  navbar,
  artwork,
  activeCardId,
  cardExpanded,
}: {
  navbar: RefObject<HTMLElement | null>;
  artwork: RefObject<HTMLDivElement | null>;
  activeCardId: string | null;
  cardExpanded: boolean;
}) {
  const offset = useRef(0);
  const overlay = useRef<HTMLElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const messageInput = useRef<HTMLTextAreaElement>(null);
  const header = useRef<HTMLElement>(null);
  const messageInputId = useId();
  const logId = useId();
  const moderatorButton = useRef<HTMLButtonElement>(null);
  const moderatorHeading = useRef<HTMLElement>(null);
  const socket = useRef<WebSocket | null>(null),
    log = useRef<HTMLDivElement>(null),
    launcher = useRef<HTMLButtonElement>(null),
    follow = useRef(true);
  const [open, setOpen] = useState(
    () =>
      typeof window !== "undefined" &&
      !window.matchMedia(mobileChat).matches,
  );
  const [composing, setComposing] = useState(false),
    [menu, setMenu] = useState(false);
  const [hiddenByEye, setHiddenByEye] = useState(!open);
  const [hiddenForZoom, setHiddenForZoom] = useState(cardExpanded);
  const [lastCardExpanded, setLastCardExpanded] = useState(cardExpanded);
  const messagesHidden = hiddenByEye || hiddenForZoom;
  const [messages, set] = useState<Message[]>([]),
    [limits, restrict] = useState<Limit[]>([]),
    [selected, select] = useState<number | null>(null);
  const [admin, role] = useState(false),
    [online, connect] = useState(false),
    [enabled, setEnabled] = useState(false),
    [count, people] = useState<number | null>(null),
    [error, warn] = useState(""),
    [retry, restart] = useState(0);
  const [nickname, setNickname] = useState(readAssemblyChatNickname);
  const [nicknameDraft, setNicknameDraft] = useState<string | null>(null),
    [restoreDraft, setRestoreDraft] = useState<string | null>(null),
    [guestName, setGuestName] = useState(""),
    [body, draft] = useState("");
  const [nextSendAt, setNextSendAt] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [emojiOpen, setEmojiOpen] = useState(false);
  if (cardExpanded !== lastCardExpanded) {
    setLastCardExpanded(cardExpanded);
    setHiddenForZoom(cardExpanded);
  }
  const closeComposer = useCallback((restoreFocus = true) => {
    const focusInChat = overlay.current?.contains(document.activeElement);
    setComposing(false);
    setNicknameDraft(null);
    setEmojiOpen(false);
    if (restoreFocus && focusInChat)
      header.current?.focus({ preventScroll: true });
  }, []);
  const close = useCallback(
    (restoreFocus = true) => {
      closeComposer(false);
      setOpen(false);
      setHiddenByEye(true);
      setMenu(false);
      setRestoreDraft(null);
      select(null);
      if (restoreFocus)
        requestAnimationFrame(() =>
          launcher.current?.focus({ preventScroll: true }),
        );
    },
    [closeComposer],
  );
  useEffect(() => {
    const root = overlay.current;
    const nav = navbar.current;
    if (!root || !nav) return;
    const portrait = activeCardId
      ? artwork.current?.querySelector(".assembly-seat-portrait")
      : null;
    const measure = () => {
      const bounds = root.getBoundingClientRect();
      const navbarBottom = nav.getBoundingClientRect().bottom - bounds.top;
      root.style.setProperty("--chat-navbar-bottom", `${navbarBottom}px`);
      if (portrait) {
        const card = portrait.getBoundingClientRect();
        const paintedBottom =
          card.top + (card.height * cardShieldBottom) / cardHeight;
        root.style.setProperty(
          "--chat-card-bottom",
          `${bounds.bottom - paintedBottom}px`,
        );
      } else {
        root.style.removeProperty("--chat-card-bottom");
      }
    };
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    observer.observe(root);
    if (nav.parentElement) observer.observe(nav.parentElement);
    if (portrait) observer.observe(portrait);
    measure();
    return () => observer.disconnect();
  }, [activeCardId, artwork, navbar]);
  useEffect(() => {
    if (!open || admin) return;
    let timer: number;
    function update() {
      const remaining = nextSendAt - Date.now() - offset.current;
      setSecondsLeft(Math.max(0, Math.ceil(remaining / 1000)));
      if (remaining > 0)
        timer = window.setTimeout(update, remaining % 1000 || 1000);
    }
    update();
    return () => clearTimeout(timer);
  }, [open, admin, nextSendAt]);
  useEffect(() => {
    if (!open) return;
    const chat = overlay.current;
    const composerPanel = panel.current;
    if (!chat || !composerPanel) return;
    const mobile = window.matchMedia(mobileChat);
    function dismissOutside(event: MouseEvent) {
      if (event.target instanceof Node && !chat?.contains(event.target))
        close(false);
    }
    document.addEventListener("click", dismissOutside, true);
    const viewport = window.visualViewport;
    let restingLayoutHeight = window.innerHeight;
    let restingVisibleHeight =
      (viewport?.height ?? restingLayoutHeight) * (viewport?.scale ?? 1);
    let docked = false;
    const fit = () => {
      const layoutHeight = window.innerHeight;
      const visibleHeight = viewport?.height ?? layoutHeight;
      const scale = viewport?.scale ?? 1;
      const layoutResized =
        restingLayoutHeight - layoutHeight >= minimumKeyboardHeight;
      const editing = chat.querySelector("input:focus, textarea:focus") !== null;
      docked =
        mobile.matches &&
        (editing || docked) &&
        (layoutResized ||
          restingVisibleHeight - visibleHeight * scale >= minimumKeyboardHeight);
      if (!editing && !docked) {
        restingLayoutHeight = layoutHeight;
        restingVisibleHeight = visibleHeight * scale;
      }
      composerPanel.toggleAttribute("data-keyboard-docked", docked);
      if (!docked) return;
      const bounds = chat.getBoundingClientRect();
      // The resized layout already ends above the keyboard at normal zoom.
      const useLayoutViewport = layoutResized && scale === 1;
      const top = useLayoutViewport ? 0 : (viewport?.offsetTop ?? 0);
      const bottom = useLayoutViewport ? layoutHeight : top + visibleHeight;
      composerPanel.style.setProperty(
        "--chat-keyboard-inset",
        `${Math.max(0, bounds.bottom - bottom)}px`,
      );
      composerPanel.style.setProperty(
        "--chat-visible-top",
        `${Math.max(0, top - bounds.top)}px`,
      );
    };
    const observer = new ResizeObserver(fit);
    observer.observe(chat);
    fit();
    window.addEventListener("resize", fit);
    viewport?.addEventListener("resize", fit);
    viewport?.addEventListener("scroll", fit);
    return () => {
      document.removeEventListener("click", dismissOutside, true);
      observer.disconnect();
      window.removeEventListener("resize", fit);
      viewport?.removeEventListener("resize", fit);
      viewport?.removeEventListener("scroll", fit);
      composerPanel.removeAttribute("data-keyboard-docked");
      composerPanel.style.removeProperty("--chat-keyboard-inset");
      composerPanel.style.removeProperty("--chat-visible-top");
    };
  }, [open, close]);
  useEffect(() => {
    let refreshedAt = 0;
    const refreshSession = () => {
      const now = Date.now();
      if (
        document.hidden ||
        socket.current?.readyState !== WebSocket.OPEN ||
        now - refreshedAt < 1000
      )
        return;
      refreshedAt = now;
      restart((n) => n + 1);
    };
    window.addEventListener("focus", refreshSession);
    document.addEventListener("visibilitychange", refreshSession);
    return () => {
      window.removeEventListener("focus", refreshSession);
      document.removeEventListener("visibilitychange", refreshSession);
    };
  }, []);
  useEffect(() => {
    let stopped = false,
      timer: number,
      delay = 1500;
    function start() {
      const ws = new WebSocket(
        host().replace(/^http/, "ws") + "/api/assembly-chat",
      );
      socket.current = ws;
      ws.onmessage = (e) => {
        if (stopped) return;
        const p = JSON.parse(e.data);
        if (p.messages) {
          offset.current = p.now - Date.now();
          delay = 1500;
          connect(true);
          role(p.admin);
          if (!p.admin) {
            setMenu(false);
            setRestoreDraft(null);
            select(null);
            people(null);
          }
          setGuestName(p.guestName ?? "");
          set(p.messages.slice(-assemblyChatHistoryLimit));
          warn("");
        }
        if (p.count !== undefined) people(p.count);
        if (typeof p.enabled === "boolean") setEnabled(p.enabled);
        if (p.history) set(p.history.slice(-assemblyChatHistoryLimit));
        if (typeof p.nextSendAt === "number") setNextSendAt(p.nextSendAt);
        if (p.limits) restrict(p.limits);
        if (p.message) {
          set((old) => [...old, p.message].slice(-assemblyChatHistoryLimit));
        }
        if (p.deleted) set((old) => old.filter((m) => m.id !== p.deleted));
        if (p.error) warn(p.error);
        if (p.restored) {
          follow.current = true;
          setHiddenForZoom(false);
          warn("");
          setMenu(false);
          setRestoreDraft(null);
          closeComposer();
        }
        if (p.sent) {
          if (typeof p.customName === "string") {
            setNickname(p.customName || null);
            try {
              if (p.customName)
                localStorage.setItem(assemblyChatNicknameStorageKey, p.customName);
              else localStorage.removeItem(assemblyChatNicknameStorageKey);
            } catch {
              // The active nickname can still be kept in memory.
            }
          }
          draft("");
          warn("");
          closeComposer();
        }
      };
      ws.onclose = (e) => {
        if (stopped) return;
        connect(false);
        role(false);
        people(null);
        restrict([]);
        if (e.code === 4001 || e.code === 4003) {
          set([]);
          warn(
            e.code === 4003
              ? "Приступ је забрањен."
              : "Уклоњени сте из разговора.",
          );
          return;
        }
        timer = window.setTimeout(start, delay);
        delay = Math.min(delay * 2, 60000);
      };
    }
    start();
    return () => {
      stopped = true;
      clearTimeout(timer);
      socket.current?.close();
    };
  }, [retry, closeComposer]);
  useEffect(() => {
    if (log.current && follow.current)
      log.current.scrollTop = log.current.scrollHeight;
  }, [messages, open, menu, messagesHidden]);
  useEffect(() => {
    if (selected !== null)
      log.current
        ?.querySelector(".chat-message-actions")
        ?.scrollIntoView({ block: "nearest" });
  }, [selected]);
  useEffect(() => {
    if (menu) moderatorHeading.current?.focus();
  }, [menu]);
  function send(data: object) {
    if (socket.current?.readyState === 1) {
      warn("");
      socket.current.send(JSON.stringify(data));
      select(null);
    }
  }
  function showMessages() {
    follow.current = true;
    setHiddenByEye(false);
    setHiddenForZoom(false);
  }
  function toggleMessageActions(messageId: number) {
    if (!open) {
      follow.current = false;
      setOpen(true);
    }
    select((current) => (current === messageId ? null : messageId));
  }
  const target = messages.find((m) => m.id === selected);
  const visible = enabled ? messages : [];
  const coolingDown = !admin && secondsLeft > 0;
  const canSend = online && enabled && !coolingDown && body.trim().length > 0;
  const countdown = `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, "0")}`;
  const presenceLabel = !enabled
    ? "Разговор је заустављен."
    : admin
      ? `Присутно${count === null ? "" : ` ${count}`}`
      : "Уживо";
  function finishNicknameEdit() {
    setNicknameDraft(null);
    requestAnimationFrame(() => messageInput.current?.focus());
  }
  function finishModeratorOptions() {
    setMenu(false);
    setRestoreDraft(null);
    requestAnimationFrame(() => moderatorButton.current?.focus());
  }
  function insertEmoji(emoji: string) {
    const input = messageInput.current;
    if (!input) return;
    const { selectionStart, selectionEnd } = input;
    const nextBody =
      body.slice(0, selectionStart) + emoji + body.slice(selectionEnd);
    if (nextBody.length > assemblyChatMessageMaxLength) return;
    draft(nextBody);
    // Restore focus during the tap so the keyboard resize can dock the composer.
    input.focus({ preventScroll: true });
    setEmojiOpen(false);
    const caret = selectionStart + emoji.length;
    requestAnimationFrame(() => input.setSelectionRange(caret, caret));
  }
  return (
    <section
      className="room-chat"
      data-release-refresh-blocked={open || Boolean(body) || undefined}
      data-disabled={online && !enabled ? "" : undefined}
      ref={overlay}
      aria-label="Разговор"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape" && open && !e.defaultPrevented) {
          e.preventDefault();
          if (emojiOpen) setEmojiOpen(false);
          else if (target) select(null);
          else if (menu) finishModeratorOptions();
          else if (nicknameDraft !== null) finishNicknameEdit();
          else if (composing) closeComposer();
          else close();
        }
      }}
    >
      <div className="chat-panel" data-open={open || undefined} ref={panel}>
        {!menu && (
          <div
            id={logId}
            className="chat-log"
            role="log"
            aria-label="Поруке"
            hidden={messagesHidden}
            tabIndex={visible.length ? 0 : undefined}
            ref={log}
            onScroll={(e) => {
              const el = e.currentTarget;
              follow.current =
                el.scrollHeight - el.scrollTop - el.clientHeight < 40;
            }}
          >
            {visible.map((m) => (
              <article
                key={m.id}
                data-moderator={m.admin ? "" : undefined}
                data-own={m.own ? "" : undefined}
                data-moderatable={admin ? "" : undefined}
                onClick={
                  admin
                    ? (event) => {
                        const target = event.target;
                        if (
                          !(target instanceof Element) ||
                          target.closest("button, .chat-message-actions") ||
                          window.getSelection()?.isCollapsed === false
                        )
                          return;
                        toggleMessageActions(m.id);
                      }
                    : undefined
                }
              >
                <div className="chat-message-heading">
                  <span className="chat-message-author">
                    {admin ? (
                      <Button
                        className="chat-message-trigger"
                        variant="ghost"
                        aria-label={"Радње за " + messageAuthor(m)}
                        aria-expanded={selected === m.id}
                        onClick={() => toggleMessageActions(m.id)}
                      >
                        <strong>{messageAuthor(m)}</strong>
                      </Button>
                    ) : (
                      <strong>{messageAuthor(m)}</strong>
                    )}
                    {Boolean(m.own) && <span className="sr-only">(ви)</span>}
                    {Boolean(m.admin) && (
                      <ShieldCheck size={16} aria-label="Модератор" />
                    )}
                  </span>
                  <time>{m.displayTime ?? time.format(m.at)}</time>
                </div>
                <div className="chat-message">{m.body}</div>
                {open && admin && selected === m.id && (
                  <div
                    className="chat-options chat-message-actions"
                    role="group"
                    aria-label={"Модерација за " + messageAuthor(m)}
                  >
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => send({ action: "delete", id: m.id })}
                    >
                      Обриши поруку
                    </Button>
                    {!m.admin && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => send({ action: "kick", id: m.id })}
                        >
                          Уклони из разговора
                        </Button>
                        {assemblyChatTimeoutMinutes.map((minutes) => (
                          <Button
                            key={minutes}
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              send({ action: "mute", id: m.id, minutes })
                            }
                          >
                            Утишај на {minutes} мин.
                          </Button>
                        ))}
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => {
                            if (
                              confirm(
                                `Забрани приступ за ${m.name} на 24 сата?`,
                              )
                            )
                              send({ action: "ban", id: m.id });
                          }}
                        >
                          Забрани приступ на 24 сата
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
        {open && online && enabled && !menu && <ChatRules />}
        {open && (
          <div className="chat-surface">
            <header ref={header} tabIndex={-1}>
              <small
                className="chat-presence"
                role={online && !enabled ? "status" : undefined}
              >
                {online ? (
                  <>
                    <span className="chat-presence-dot" aria-hidden="true" />
                    {presenceLabel}
                  </>
                ) : (
                  "Веза није успостављена"
                )}
              </small>
            </header>
            <div className="chat-controls">
              {menu && admin && restoreDraft !== null ? (
                <form
                  className="chat-compose chat-moderator-options"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (enabled && restoreDraft.trim())
                      send({ action: "restore", draft: restoreDraft });
                  }}
                >
                  <label htmlFor={messageInputId}>
                    Унесите време (ЧЧ:ММ) и текст сваке поруке у засебан ред.
                  </label>
                  <Textarea
                    id={messageInputId}
                    rows={4}
                    autoFocus
                    maxLength={assemblyChatRestoreMaxLength}
                    value={restoreDraft}
                    onChange={(e) => setRestoreDraft(e.target.value)}
                  />
                  <div className="chat-compose-footer">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setRestoreDraft(null);
                        warn("");
                        requestAnimationFrame(() =>
                          moderatorHeading.current?.focus(),
                        );
                      }}
                    >
                      Одустани
                    </Button>
                    <Button
                      className="chat-send"
                      type="submit"
                      size="sm"
                      disabled={!enabled || !restoreDraft.trim()}
                    >
                      Врати поруке
                    </Button>
                  </div>
                </form>
              ) : menu && admin ? (
                <div className="chat-options chat-moderator-options">
                  <strong tabIndex={-1} ref={moderatorHeading}>
                    {moderatorName} · Ограничења
                  </strong>
                  {limits.map((restriction) => {
                    const action =
                      restriction.kind === "ban"
                        ? "Укини забрану"
                        : "Укини утишавање";
                    return (
                      <Button
                        key={restriction.guest}
                        className="chat-restriction"
                        size="sm"
                        variant="outline"
                        aria-label={`${restriction.name} · ${action}`}
                        onClick={() =>
                          send({ action: "lift", guest: restriction.guest })
                        }
                      >
                        <span>{restriction.name}</span>
                        <span>{action}</span>
                      </Button>
                    );
                  })}
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!enabled}
                    onClick={() => setRestoreDraft("")}
                  >
                    Врати поруке
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => send({ action: "logout" })}
                  >
                    Одјави се из разговора
                  </Button>
                  <Button size="sm" onClick={finishModeratorOptions}>
                    Готово
                  </Button>
                </div>
              ) : (
                <>
                  {!admin && nicknameDraft !== null ? (
                    <form
                      key="nickname"
                      className="chat-compose"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const name = nicknameDraft.trim();
                        setNickname(name && name !== guestName ? name : null);
                        finishNicknameEdit();
                      }}
                    >
                      <Input
                        aria-label="Надимак"
                        enterKeyHint="done"
                        autoFocus
                        onFocus={(e) => e.currentTarget.select()}
                        placeholder={guestName || "Надимак"}
                        maxLength={assemblyChatNicknameMaxLength}
                        value={nicknameDraft}
                        onChange={(e) => setNicknameDraft(e.target.value)}
                      />
                      <div className="chat-compose-footer">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={(e) => {
                            e.preventDefault();
                            finishNicknameEdit();
                          }}
                        >
                          Одустани
                        </Button>
                        <Button type="submit" size="sm">
                          Готово
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <form
                      key="message"
                      className="chat-compose"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (
                          !canSend ||
                          (!admin && nextSendAt > Date.now() + offset.current)
                        )
                          return;
                        follow.current = true;
                        const name = nickname?.trim();
                        send({
                          action: "send",
                          name: name === guestName ? "" : name,
                          body,
                        });
                      }}
                    >
                      <div
                        className="chat-message-field"
                        data-composing={composing || undefined}
                        data-emoji-open={emojiOpen || undefined}
                      >
                        <Textarea
                          ref={messageInput}
                          id={messageInputId}
                          aria-label="Порука"
                          enterKeyHint="send"
                          placeholder={
                            coolingDown
                              ? `До следеће поруке: ${countdown}`
                              : "Напиши поруку…"
                          }
                          rows={3}
                          autoResize
                          maxLength={assemblyChatMessageMaxLength}
                          required
                          value={body}
                          onFocus={() => setComposing(true)}
                          onValueChange={draft}
                          onKeyDown={(event) => {
                            if (
                              event.key !== "Enter" ||
                              event.shiftKey ||
                              event.nativeEvent.isComposing
                            )
                              return;
                            event.preventDefault();
                            if (canSend && !event.repeat)
                              event.currentTarget.form?.requestSubmit();
                          }}
                        />
                        <Popover open={emojiOpen} onOpenChange={setEmojiOpen}>
                          <PopoverTrigger
                            aria-label="Изабери емоџи"
                            hidden={!composing}
                            render={
                              <Button
                                className="assembly-panel-action chat-emoji-trigger"
                                size="icon-sm"
                                variant="ghost"
                              />
                            }
                          >
                            <Smile aria-hidden="true" />
                          </PopoverTrigger>
                          <PopoverContent
                            className="chat-emoji-picker"
                            anchor={`[id="${messageInputId}"]`}
                            side="top"
                            align="end"
                            sideOffset={4}
                            collisionPadding={12}
                            aria-label="Емоџи"
                          >
                            {emojiOpen && (
                              <ChatEmojiPicker onSelect={insertEmoji} />
                            )}
                          </PopoverContent>
                        </Popover>
                      </div>
                      <div className="chat-compose-footer" hidden={!composing}>
                        {admin ? (
                          <Button
                            ref={moderatorButton}
                            className="chat-admin-badge"
                            variant="ghost"
                            size="sm"
                            aria-label={`${moderatorName} ✓ · Подешавања разговора`}
                            onClick={() => {
                              select(null);
                              setEmojiOpen(false);
                              setMenu(true);
                            }}
                          >
                            {moderatorName} ✓
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={(e) => {
                              e.preventDefault();
                              setEmojiOpen(false);
                              setNicknameDraft(nickname ?? guestName);
                            }}
                          >
                            Надимак
                          </Button>
                        )}
                        <Button
                          className="chat-send"
                          type="submit"
                          size="sm"
                          disabled={!canSend}
                        >
                          <Send aria-hidden="true" />
                          Пошаљи
                        </Button>
                      </div>
                    </form>
                  )}
                </>
              )}
              {error && <small role="alert">{error}</small>}
              {!online && (
                <Button variant="outline" onClick={() => restart((n) => n + 1)}>
                  Повежи се поново
                </Button>
              )}
            </div>
          </div>
        )}
        {!open && (
          <div className="chat-launch-actions">
            {visible.length > 0 && (
              <Button
                className="chat-message-visibility"
                size="icon"
                aria-label={messagesHidden ? "Прикажи поруке" : "Сакриј поруке"}
                aria-controls={logId}
                aria-expanded={!messagesHidden}
                onClick={() => {
                  if (messagesHidden) showMessages();
                  else setHiddenByEye(true);
                }}
              >
                {messagesHidden ? (
                  <EyeOff aria-hidden="true" />
                ) : (
                  <Eye aria-hidden="true" />
                )}
              </Button>
            )}
            <Button
              ref={launcher}
              className="chat-launch"
              variant={online && !enabled ? "ghost" : "default"}
              size="icon"
              aria-label="Отвори разговор"
              aria-expanded={false}
              onClick={() => {
                showMessages();
                setOpen(true);
                requestAnimationFrame(() =>
                  header.current?.focus({ preventScroll: true }),
                );
              }}
            >
              <MessageCircle fill="currentColor" aria-hidden="true" />
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
