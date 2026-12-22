"use client";

import { useCallback, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  createDialogController,
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  cardHeight,
  cardWidth,
  paintCardBack,
  type DeputyCard,
} from "@/app/institucije/skupstina/deputy-card";
import type { DeputyMessageCounts } from "@/lib/deputy-messages";
import {
  DeputyMessageThread,
  useDeputyMessageForm,
} from "./deputy-message-form";
import "./deputy-card-back.css";

const artworkDensity = 6;

function cardTravel(
  dialog: HTMLDivElement,
  portrait: HTMLCanvasElement,
): Keyframe[] {
  const origin = portrait.getBoundingClientRect();
  const x =
    origin.x + origin.width / 2 - dialog.offsetLeft - dialog.offsetWidth / 2;
  const y =
    origin.y + origin.height / 2 - dialog.offsetTop - dialog.offsetHeight / 2;
  return [
    {
      transform: `translate(${x}px, ${y}px) scale(${origin.width / dialog.offsetWidth})`,
    },
    { transform: "translate(0, 0) scale(1)" },
  ];
}

function durationMs(value: string) {
  return parseFloat(value) * (value.endsWith("ms") ? 1 : 1000);
}

export function DeputyCardBack({
  deputy,
  term,
  controller,
  messagesEnabled,
  remainingMessages,
  contactedToday,
  acceptCounts,
}: {
  deputy: DeputyCard;
  term: number;
  controller: ReturnType<typeof createDialogController>;
  messagesEnabled: boolean;
  remainingMessages?: number;
  contactedToday: boolean;
  acceptCounts: (counts: DeputyMessageCounts) => void;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const content = useRef<HTMLDivElement>(null);
  const pointerFlip = useRef(false);
  const rotor = useRef<HTMLDivElement>(null);
  const motion = useRef<{
    travel: Animation;
    turn: Animation;
    closing: boolean;
  } | null>(null);
  const front = useRef<HTMLCanvasElement>(null);
  const back = useRef<HTMLCanvasElement>(null);
  const form = useDeputyMessageForm(
    deputy.id,
    term,
    open && messagesEnabled,
    acceptCounts,
  );
  const portrait = useCallback(
    () =>
      trigger.current?.parentElement?.querySelector<HTMLCanvasElement>(
        ".assembly-seat-portrait",
      ),
    [],
  );
  const mountContent = useCallback(
    (dialog: HTMLDivElement | null) => {
      content.current = dialog;
      if (!dialog) {
        const previous = motion.current;
        motion.current = null;
        previous?.travel.cancel();
        previous?.turn.cancel();
        return;
      }

      const style = getComputedStyle(dialog);
      const backContext = back.current?.getContext("2d");
      if (backContext) {
        backContext.setTransform(artworkDensity, 0, 0, artworkDensity, 0, 0);
        paintCardBack(backContext, style.getPropertyValue("--brand").trim());
      }

      const source = portrait();
      const face = front.current;
      const rotatingCard = rotor.current;
      if (
        pointerFlip.current &&
        source &&
        face &&
        rotatingCard &&
        dialog.offsetWidth
      ) {
        face.getContext("2d")?.drawImage(source, 0, 0, face.width, face.height);
        const duration =
          durationMs(style.getPropertyValue("--motion-duration-panel").trim()) +
          durationMs(
            style.getPropertyValue("--motion-duration-feedback").trim(),
          );
        motion.current = {
          closing: false,
          travel: dialog.animate(cardTravel(dialog, source), {
            duration,
            fill: "both",
            easing: style.getPropertyValue("--motion-ease-drawer").trim(),
          }),
          turn: rotatingCard.animate(
            [
              { transform: "perspective(64rem) rotateY(-180deg)" },
              { transform: "perspective(64rem) rotateY(0deg)" },
            ],
            { duration, fill: "both", easing: "ease-in-out" },
          ),
        };
      }
    },
    [portrait],
  );

  return (
    <Dialog
      controller={controller}
      open={open}
      onOpenChangeComplete={(next) => {
        if (!next) {
          (opener.current?.isConnected
            ? opener.current
            : trigger.current
          )?.focus({ preventScroll: true });
          form.clearFeedback();
        }
      }}
      onOpenChange={(next, details) => {
        if (next) {
          const target = details.event?.target;
          opener.current =
            target instanceof Element ? target.closest("button") : null;
          pointerFlip.current =
            (details.source === "mouse" ||
              details.source === "pen" ||
              details.source === "touch") &&
            matchMedia("(prefers-reduced-motion: no-preference)").matches;
          form.reloadHistory();
          setOpen(true);
          return;
        }
        const dialog = content.current;
        const current = motion.current;
        const source = portrait();
        if (
          details.reason === "escape-key" ||
          !pointerFlip.current ||
          !current ||
          !dialog ||
          !source
        ) {
          setOpen(false);
          return;
        }
        details.cancel();
        if (current.closing) return;
        current.closing = true;
        if (
          current.travel.playState === "finished" &&
          current.travel.effect instanceof KeyframeEffect
        ) {
          current.travel.effect.setKeyframes(cardTravel(dialog, source));
        }
        current.travel.reverse();
        current.turn.reverse();
        void Promise.allSettled([
          current.travel.finished,
          current.turn.finished,
        ]).then(() => {
          if (motion.current !== current) return;
          setOpen(false);
        });
      }}
    >
      <DialogTrigger
        data-release-refresh-blocked={Boolean(form.message) || form.sending || undefined}
        ref={trigger}
        aria-label={`Окрени картицу: ${deputy.name}`}
        render={
          <Button variant="ghost" className="assembly-deputy-card-trigger" />
        }
      />
      <DialogContent
        ref={mountContent}
        className="assembly-deputy-card-dialog"
        showCloseButton={false}
        initialFocus="content"
        onClick={(event) => {
          const target = event.target;
          if (
            target instanceof Element &&
            target.closest("button, .ui-dialog, .ui-overlay") === event.currentTarget &&
            !window.getSelection()?.toString()
          )
            controller.close();
        }}
      >
        <div className="assembly-deputy-card-rotor" ref={rotor}>
          <canvas
            aria-hidden="true"
            className="assembly-deputy-card-front"
            width={cardWidth * artworkDensity}
            height={cardHeight * artworkDensity}
            ref={front}
          />
          <div className="assembly-deputy-card-back">
            <canvas
              aria-hidden="true"
              className="assembly-deputy-card-back-art"
              width={cardWidth * artworkDensity}
              height={cardHeight * artworkDensity}
              ref={back}
            />
            <div className="assembly-deputy-card-back-details">
              <DialogTitle className="assembly-deputy-card-back-name">
                {deputy.name}
              </DialogTitle>
              {messagesEnabled && (
                <DeputyMessageThread
                  form={form}
                  deputyName={deputy.name}
                  remainingMessages={remainingMessages}
                  contactedToday={contactedToday}
                />
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
