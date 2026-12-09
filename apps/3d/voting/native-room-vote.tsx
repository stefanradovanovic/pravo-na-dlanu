"use client";

import { Button } from "@/components/ui/button";
import { createPortal } from "react-dom";
import { hallVoteAction } from "../../../convex/hallPollContract";
import { Turnstile } from "./turnstile";
import {
  hallTurnstileKey,
  hallVotingConfigured,
  type useHallVoting,
} from "./use-hall-voting";

export function NativeRoomVote({
  voting,
  selection,
  overlay,
  onOptimistic,
  onRollback,
}: {
  voting: ReturnType<typeof useHallVoting>;
  selection: () => string | undefined;
  overlay: HTMLElement | null;
  onOptimistic: (id: string) => void;
  onRollback: (ownVote?: string) => void;
}) {
  const open = voting.open && !voting.unavailable && hallVotingConfigured;
  return (
    <>
      {open && (!voting.pendingVote || voting.locked) && (
        <Button
          variant="outline"
          className="w-full whitespace-normal disabled:opacity-100"
          disabled={voting.locked}
          aria-live="polite"
          onClick={(event) => {
            const candidate = selection();
            if (
              !event.isTrusted ||
              !candidate ||
              !voting.poll?.options.some((option) => option.id === candidate)
            )
              return;
            voting.vote(
              candidate,
              (target) => onOptimistic(target.optionId),
              (_target, ownVote) => onRollback(ownVote),
            );
          }}
        >
          {voting.locked
            ? (voting.ownVote ? "Глас је забележен · " : "Већ је гласано · ") +
              voting.timer
            : "Гласај"}
        </Button>
      )}
      {open && voting.notice?.kind === "error" && (
        <p role="alert" className="bg-background p-2 text-foreground">
          {voting.notice.message}
        </p>
      )}
      {overlay &&
        voting.verifying &&
        hallTurnstileKey &&
        createPortal(
          <div className="w-full max-w-sm bg-background p-2">
            <Turnstile
              siteKey={hallTurnstileKey}
              action={hallVoteAction}
              onToken={voting.confirmChallenge}
              onFailure={voting.failChallenge}
            />
          </div>,
          overlay,
        )}
    </>
  );
}
