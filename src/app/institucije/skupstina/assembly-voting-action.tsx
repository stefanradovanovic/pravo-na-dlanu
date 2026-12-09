"use client";

import { createPortal } from "react-dom";
import {
  useEffectEvent,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogTrigger } from "@/components/ui/dialog";
import {
  assemblyVotingPanelHref,
  type AssemblyVotingPanel,
} from "@/lib/assembly-voting-panel";

import { StandingsDialog } from "./rang-lista/standings-dialog";

const panelOrigin = process.env.NEXT_PUBLIC_ASSEMBLY_VOTING_ORIGIN;

export function AssemblyVotingAction({
  target,
  getTarget,
  fallback,
  fallbackLabel,
  label,
  children,
  className,
  variant = "outline",
  size,
  theme,
  onCoveredChange,
}: {
  target: AssemblyVotingPanel;
  getTarget?: () => AssemblyVotingPanel;
  fallback: string;
  fallbackLabel?: string;
  label: string;
  children: ReactNode;
  className?: string;
  variant?: "default" | "outline";
  size?: "sm";
  theme?: "light";
  onCoveredChange?: (covered: boolean) => void;
}) {
  const [panel, setPanel] = useState<{
    href: string;
    open: boolean;
  }>();

  if (!panelOrigin)
    return (
      <a
        className={buttonVariants({ variant, size, className })}
        data-theme={theme}
        href={fallback}
        title={label + " на главном сајту"}
      >
        {fallbackLabel ?? children}
      </a>
    );

  const origin = panelOrigin;
  return (
    <Dialog
      open={panel?.open ?? false}
      onOpenChange={(open) => {
        if (open) {
          onCoveredChange?.(true);
          setPanel({
            open: true,
            href: assemblyVotingPanelHref(origin, getTarget?.() ?? target),
          });
        } else {
          setPanel((value) => value && { ...value, open: false });
        }
      }}
      onOpenChangeComplete={(open) => {
        if (!open) {
          setPanel(undefined);
          onCoveredChange?.(false);
        }
      }}
    >
      <DialogTrigger
        render={
          <Button
            className={className}
            variant={variant}
            size={size}
            data-theme={theme}
          />
        }
      >
        {children}
      </DialogTrigger>
      {panel && (
        <StandingsDialog
          title={label}
          initialFocus="content"
          data-theme="light"
        >
          <VotingFrame href={panel.href} label={label} />
        </StandingsDialog>
      )}
    </Dialog>
  );
}

function VotingFrame({
  href,
  label,
  onMessage,
}: {
  href: string;
  label: string;
  onMessage?: (
    source: Window,
    origin: string,
    data: MessageEvent["data"],
  ) => void;
}) {
  const [height, setHeight] = useState<number>();
  const notify = useEffectEvent(
    (source: Window, origin: string, data: MessageEvent["data"]) =>
      onMessage?.(source, origin, data),
  );
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const origin = new URL(href).origin;
    function resize(event: MessageEvent) {
      const iframe = frame.current;
      if (
        !iframe ||
        event.source !== iframe.contentWindow ||
        event.origin !== origin
      )
        return;
      if (iframe.contentWindow)
        notify(iframe.contentWindow, origin, event.data);
      const height = event.data?.height;
      if (
        event.data?.type === "assembly-voting-height" &&
        Number.isFinite(height) &&
        height > 0
      )
        setHeight(Math.ceil(height));
    }
    window.addEventListener("message", resize);
    // Older or locally hosted panels may not report their height.
    const fallback = window.setTimeout(
      () => setHeight((value) => value ?? 0),
      5000,
    );
    return () => {
      window.clearTimeout(fallback);
      window.removeEventListener("message", resize);
    };
  }, [href]);

  return (
    <>
      {" "}
      {height === undefined && <p role="status">Учитавање…</p>}
      <iframe
        ref={frame}
        className="min-h-0 w-full border-0"
        style={{
          height: height === 0 ? "65vh" : (height ?? 1),
          visibility: height !== undefined ? "visible" : "hidden",
          colorScheme: "light",
        }}
        src={href}
        title={label}
      />
      {height === 0 && (
        <a className="text-link" href={href}>
          Настави на главном сајту
        </a>
      )}
    </>
  );
}

export function EmbeddedPersonalGrades() {
  const href = assemblyVotingPanelHref(
    panelOrigin || "https://pravonadlanu.com",
    { view: "personal" },
  );
  return panelOrigin ? (
    <VotingFrame href={href} label="Моје оцене" />
  ) : (
    <a className="text-link" href={href}>
      Моје оцене
    </a>
  );
}

// Keep the room button in the scene. The main origin owns the credential,
// challenge and cooldown. A fresh click authorizes exactly one matching vote.
export function RoomVoteAction({
  room,
  pollId,
  selection,
  overlay,
  highlight,
}: {
  room: "hall" | "office";
  pollId: string;
  selection: () => string | undefined;
  overlay: HTMLElement | null;
  highlight: (id?: string) => void;
}) {
  const intent = useRef<{ candidate: string; expires: number } | null>(null);
  const [href, setHref] = useState("");
  const [caption, setCaption] = useState("");
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!href || caption) return;
    const timer = setTimeout(() => setShow(true), 5000);
    return () => clearTimeout(timer);
  }, [href, caption]);
  function close() {
    intent.current = null;
    setHref("");
    setCaption("");
    setShow(false);
    highlight(undefined);
  }
  return (
    <>
      <Button
        variant="outline"
        className="w-full whitespace-normal disabled:opacity-100"
        disabled={!!href || !overlay}
        aria-live="polite"
        onClick={(event) => {
          const candidate = selection();
          if (!event.isTrusted || !candidate || !panelOrigin || href) return;
          intent.current = { candidate, expires: Date.now() + 30000 };
          const url = new URL(
            assemblyVotingPanelHref(panelOrigin, { view: room, candidate }),
          );
          url.searchParams.set("mode", "submit");
          setHref(url.href);
        }}
      >
        {caption || (href ? "Бележи се глас…" : "Гласај")}
      </Button>
      {href &&
        overlay &&
        createPortal(
          <div
            className={show ? "w-full max-w-sm bg-background p-2" : "hidden"}
          >
            <VotingFrame
              href={href}
              label={
                room === "office"
                  ? "Гласање у Кабинету председника"
                  : "Гласање у Централном холу"
              }
              onMessage={(source, origin, data) => {
                if (data?.type === `assembly-${room}-ready`) {
                  const vote = intent.current;
                  intent.current = null;
                  if (vote && Date.now() < vote.expires)
                    source.postMessage(
                      {
                        type: `assembly-${room}-vote`,
                        pollId,
                        candidate: vote.candidate,
                      },
                      origin,
                    );
                }
                if (
                  data?.type !== `assembly-${room}-status` ||
                  data.pollId !== pollId
                )
                  return;
                if (data.expired) {
                  close();
                  return;
                }
                if (typeof data.timer === "string") {
                  setCaption(
                    (data.ownVote
                      ? "Глас је забележен · "
                      : "Већ је гласано · ") + data.timer,
                  );
                  highlight(data.ownVote);
                  setShow(false);
                } else if (data.attention) setShow(true);
              }}
            />
            {show && (
              <Button variant="outline" size="sm" onClick={close}>
                Затвори
              </Button>
            )}
          </div>,
          overlay,
        )}
    </>
  );
}
