"use client";

import { ClipboardList, Share2 } from "lucide-react";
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
import { deputyCameraHref } from "./use-chamber-view";
import { RankingPortrait } from "./rang-lista/ranking-portrait";
import { StandingsTable } from "./rang-lista/standings-table";
import { shareRatingBoard } from "./share-rating-board";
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

type BoardMember = Pick<Member, "id" | "name">;

function BoardSlots({
  endpoint,
  members,
  onVisit,
}: {
  endpoint: URL;
  members: BoardMember[];
  onVisit: () => void;
}) {
  const { board, retry } = useRatingBoard(endpoint);
  const [sharing, setSharing] = useState(false);
  const [shareMessage, setShareMessage] = useState("");
  const byScore = new Map(
    board?.grades.map(({ score, memberId }) => [score, memberId]),
  );
  const rows = scores.map((score) => {
    const memberId = byScore.get(score);
    const member = members.find(({ id }) => id === memberId);
    return {
      score,
      memberId,
      name: member?.name ?? (memberId ? "Народни посланик" : undefined),
    };
  });

  async function share() {
    setShareMessage("");
    setSharing(true);
    try {
      const result = await shareRatingBoard(rows);
      if (result === "downloaded") setShareMessage("Слика је преузета.");
    } catch {
      setShareMessage("Слика није направљена. Покушајте поново.");
    } finally {
      setSharing(false);
    }
  }

  return (
    <>
      {!board?.checked && !board?.failed && (
        <p className="assembly-board-status" role="status">
          Учитавање оцена…
        </p>
      )}
      {board?.failed && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p role="alert">Учитавање оцена није успело.</p>
          <Button size="sm" variant="outline" onClick={retry}>
            Покушајте поново
          </Button>
        </div>
      )}
      <StandingsTable label="Поени од 12 до 1">
        <thead>
          <tr>
            <th scope="col">Посланик</th>
            <th scope="col" className="assembly-board-score">
              Поена
            </th>
          </tr>
        </thead>
        <tbody aria-busy={!board?.checked && !board?.failed}>
          {rows.map(({ score, memberId, name }, index) => (
            <tr
              key={score}
              data-ranking-place={index < 3 ? index + 1 : undefined}
            >
              <th scope="row">
                {memberId ? (
                  <span className="assembly-ranking-person">
                    <RankingPortrait id={memberId} />
                    <a
                      className="text-link underline"
                      href={deputyCameraHref(memberId)}
                      onClick={onVisit}
                    >
                      {name}
                    </a>
                  </span>
                ) : (
                  <>
                    <span
                      className="assembly-ranking-person"
                      aria-hidden="true"
                    >
                      <span className="assembly-ranking-portrait assembly-board-empty">
                        —
                      </span>
                    </span>
                    {board?.checked && (
                      <span className="sr-only">Слободна оцена</span>
                    )}
                  </>
                )}
              </th>
              <td className="assembly-board-score">{score}</td>
            </tr>
          ))}
        </tbody>
      </StandingsTable>
      <div className="assembly-board-actions">
        <Button
          variant="outline"
          size="sm"
          disabled={!board?.checked || !byScore.size || sharing}
          onClick={() => void share()}
        >
          <Share2 aria-hidden="true" />
          {sharing ? "Припрема слике…" : "Подели"}
        </Button>
        {shareMessage && (
          <p role="status" className="text-sm">
            {shareMessage}
          </p>
        )}
      </div>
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
        className="assembly-standings-dialog assembly-board-dialog"
        data-assembly-board-dialog=""
        initialFocus="content"
        finalFocus={() => trigger.current}
      >
        <DialogHeader>
          <DialogTitle>Моје оцене</DialogTitle>
          <DialogDescription>
            Приватна табела за текући термин.
          </DialogDescription>
        </DialogHeader>
        {open && (
          <BoardSlots
            endpoint={ratingConfiguration.endpoint}
            members={members}
            onVisit={() => setOpen(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
