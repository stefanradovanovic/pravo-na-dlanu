"use client";

import { ClipboardList, UserRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  singleUseRatingScores,
  type RatingBoard,
} from "../../../../convex/ratingContract";
import { guestCredentialKey, readCredential } from "./guest-credential";
import type { Member } from "./member-map";
import {
  openRatingBoardChannel,
  ratingConfiguration,
  ratingRequest,
} from "./rating-client";
import { useVotingWindow } from "./use-voting-hours";
import "./personal-rating-board.css";

const scores = [...singleUseRatingScores].reverse();
const emptyGrades: RatingBoard["grades"] = [];
type BoardState = {
  grades: RatingBoard["grades"];
  checked: boolean;
  failed?: boolean;
};

function useRatingBoard(endpoint: URL) {
  const windowState = useVotingWindow();
  const session = JSON.stringify([
    windowState?.schedule.on,
    windowState?.schedule.windowId,
    windowState?.schedule.paused,
    windowState?.until,
  ]);
  const [result, setResult] = useState<{
    session: string;
    board: BoardState;
  }>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let request: AbortController | undefined;
    let expiry: number | undefined;
    const show = (board: BoardState) => setResult({ session, board });

    async function refresh() {
      request?.abort();
      const credential = readCredential();
      if (!credential) {
        window.clearTimeout(expiry);
        show({ grades: emptyGrades, checked: true });
        return;
      }
      const controller = new AbortController();
      request = controller;
      const board = await ratingRequest(
        endpoint,
        { operation: "board", credential },
        controller.signal,
      ).catch(() => null);
      if (controller.signal.aborted || credential !== readCredential()) return;
      window.clearTimeout(expiry);
      if (board?.status !== "ok") {
        show({ grades: emptyGrades, checked: false, failed: true });
        return;
      }
      show({ grades: board.grades, checked: true });
      if (board.endsAt !== null) {
        expiry = window.setTimeout(
          () => {
            show({ grades: emptyGrades, checked: false });
            void refresh();
          },
          Math.max(0, board.endsAt - board.now),
        );
      }
    }

    const update = () => void refresh();
    const storageChanged = (event: StorageEvent) => {
      if (event.key !== null && event.key !== guestCredentialKey) return;
      show({ grades: emptyGrades, checked: false });
      update();
    };
    const channel = openRatingBoardChannel();
    channel?.addEventListener("message", update);
    window.addEventListener("storage", storageChanged);
    window.addEventListener("focus", update);
    window.addEventListener("online", update);
    void refresh();
    return () => {
      request?.abort();
      window.clearTimeout(expiry);
      channel?.close();
      window.removeEventListener("storage", storageChanged);
      window.removeEventListener("focus", update);
      window.removeEventListener("online", update);
    };
  }, [attempt, endpoint, session]);

  return {
    board: result?.session === session ? result.board : undefined,
    retry: () => setAttempt((value) => value + 1),
  };
}

type BoardMember = Pick<Member, "id" | "name" | "photoUrl">;

function BoardSlots({
  endpoint,
  members,
}: {
  endpoint: URL;
  members: BoardMember[];
}) {
  const { board, retry } = useRatingBoard(endpoint);
  const byScore = new Map(
    board?.grades.map(({ score, memberId }) => [score, memberId]),
  );
  return (
    <>
      <p className="assembly-board-status" role="status">
        {board?.checked
          ? `${byScore.size} од ${scores.length} оцена додељено`
          : !board?.failed && "Учитавање оцена…"}
      </p>
      {board?.failed && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p role="alert">Учитавање оцена није успело.</p>
          <Button size="sm" variant="outline" onClick={retry}>
            Покушајте поново
          </Button>
        </div>
      )}
      <ol
        className="assembly-board-slots"
        role="list"
        aria-label="Оцене од 12 до 1"
        aria-busy={!board?.checked && !board?.failed}
      >
        {scores.map((score) => {
          const memberId = byScore.get(score);
          const member = memberId
            ? members.find(({ id }) => id === memberId)
            : undefined;
          return (
            <li key={score} data-assigned={memberId !== undefined}>
              <span className="assembly-board-score">
                <span className="sr-only">Оцена </span>
                {score}
              </span>
              {memberId ? (
                <>
                  <span className="assembly-board-portrait" aria-hidden="true">
                    {member?.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- Local Assembly portrait thumbnail.
                      <img
                        src={`/assembly/portraits/${memberId}.jpg`}
                        width={150}
                        height={209}
                        alt=""
                      />
                    ) : (
                      <UserRound />
                    )}
                  </span>
                  <span className="assembly-board-name">
                    {member?.name ?? "Народни посланик"}
                  </span>
                </>
              ) : (
                <span>{board?.checked ? "Слободна" : "—"}</span>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}

export function PersonalRatingBoard({
  members,
  chamber = false,
}: {
  members: BoardMember[];
  chamber?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  if (!ratingConfiguration) return null;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        ref={trigger}
        render={<Button size="sm" variant={chamber ? "ghost" : "outline"} />}
        aria-label={chamber ? "Моје оцене" : undefined}
        data-assembly-board-trigger={chamber ? "" : undefined}
      >
        <ClipboardList aria-hidden="true" />
        <span>{chamber ? "Оцене" : "Моје оцене"}</span>
      </DialogTrigger>
      <DialogContent
        className="assembly-board-dialog"
        data-assembly-board-dialog=""
        initialFocus="content"
        finalFocus={() => trigger.current}
      >
        <DialogHeader>
          <DialogTitle>Моје оцене</DialogTitle>
          <DialogDescription>
            Оцене у овом термину видљиве су само у овом прегледачу.
          </DialogDescription>
        </DialogHeader>
        {open && (
          <BoardSlots
            endpoint={ratingConfiguration.endpoint}
            members={members}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
