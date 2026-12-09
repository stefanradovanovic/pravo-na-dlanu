"use client";

import { ClipboardList, Share2 } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { assemblyViewOnly, liveAssemblyHref } from "@/lib/assembly-site";
import { Dialog, DialogTrigger } from "@/components/ui/dialog";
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
import { StandingsDialog } from "./rang-lista/standings-dialog";
import { RankedStandingsTable } from "./rang-lista/standings-table";
import { shareRatingBoard } from "./share-rating-board";
import { AssemblyVotingAction } from "./assembly-voting-action";
import "./personal-rating-board.css";

const scores = [...singleUseRatingScores].reverse();
const emptyGrades: RatingBoard["grades"] = [];
type BoardState = {
  grades: RatingBoard["grades"];
  checked: boolean;
  failed?: boolean;
};

function useRatingBoard(endpoint: URL | undefined) {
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
    if (!endpoint) return;
    const ratingEndpoint = endpoint;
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
        ratingEndpoint,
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
type RenderMemberName = (memberId: string, name: string) => ReactNode;

function BoardSlots({
  endpoint,
  members,
  onVisit,
  renderName,
  previewGrades,
}: {
  endpoint?: URL;
  members: BoardMember[];
  onVisit: () => void;
  renderName?: RenderMemberName;
  previewGrades?: RatingBoard["grades"];
}) {
  const { board: liveBoard, retry } = useRatingBoard(
    previewGrades ? undefined : endpoint,
  );
  const board = previewGrades
    ? { grades: previewGrades, checked: true, failed: false }
    : liveBoard;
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
      <RankedStandingsTable
        label="Поени од 12 до 1"
        nameHeading="Посланик"
        rows={rows.map((row, index) => ({
          ...row,
          id: String(row.score),
          name: row.name ?? "",
          place: index + 1,
          portraitId: row.memberId ?? null,
        }))}
        columns={[{ label: "Поена", cell: ({ score }) => score }]}
        renderName={({ memberId, name }) =>
          memberId ? (
            (renderName?.(memberId, name) ?? (
              <a
                className="text-link underline"
                href={deputyCameraHref(memberId)}
                onClick={onVisit}
              >
                {name}
              </a>
            ))
          ) : board?.checked ? (
            <span className="sr-only">Слободна оцена</span>
          ) : null
        }
        showRank={false}
        showPortraits
        busy={!board?.checked && !board?.failed}
      />
      <div className="assembly-board-actions">
        <Button
          variant="outline"
          size="sm"
          disabled={
            Boolean(previewGrades) ||
            !board?.checked ||
            !byScore.size ||
            sharing
          }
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

export function PersonalGrades({
  members,
  onVisit,
  renderName,
  previewGrades,
}: {
  members: BoardMember[];
  onVisit: () => void;
  renderName?: RenderMemberName;
  previewGrades?: RatingBoard["grades"];
}) {
  return (
    <div
      className="assembly-ranking-content assembly-board-dialog"
      data-assembly-board-dialog={previewGrades ? "preview" : ""}
    >
      <p className="ui-dialog-description">
        {previewGrades ? "Пробне оцене" : "Приватна табела за текући термин."}
      </p>
      {assemblyViewOnly ? (
        <AssemblyVotingAction
          target={{ view: "personal" }}
          fallback={liveAssemblyHref("#sala-3d")}
          fallbackLabel="Отвори моје оцене на главном сајту"
          label="Моје оцене"
          size="sm"
        >
          Отвори моје оцене
        </AssemblyVotingAction>
      ) : (
        <BoardSlots
          endpoint={ratingConfiguration?.endpoint}
          members={members}
          onVisit={onVisit}
          renderName={renderName}
          previewGrades={previewGrades}
        />
      )}
    </div>
  );
}
export function PersonalRatingBoard({ members }: { members: BoardMember[] }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  if (assemblyViewOnly)
    return (
      <AssemblyVotingAction
        target={{ view: "personal" }}
        fallback={liveAssemblyHref("#mapa-poslanika")}
        label="Моје оцене"
        size="sm"
      >
        <ClipboardList aria-hidden="true" />
        <span>Моје оцене</span>
      </AssemblyVotingAction>
    );
  if (!ratingConfiguration) return null;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        ref={trigger}
        render={<Button size="sm" variant="outline" />}
      >
        <ClipboardList aria-hidden="true" />
        <span>Моје оцене</span>
      </DialogTrigger>
      <StandingsDialog
        title="Моје оцене"
        initialFocus="content"
        finalFocus={() => trigger.current}
      >
        {open && (
          <PersonalGrades members={members} onVisit={() => setOpen(false)} />
        )}
      </StandingsDialog>
    </Dialog>
  );
}
