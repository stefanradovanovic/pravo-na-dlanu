"use client";

import { assemblyModelHref } from "@/lib/assembly-site";
import { useSearchParams } from "next/navigation";
import {
  lazy,
  Suspense,
  useEffectEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  assemblyVotingPanelPath,
  type AssemblyVotingPanel as Panel,
  type RoomBallotStatus,
} from "@/lib/assembly-voting-panel";
import {
  hallVoteAction,
  type PollRoom,
} from "../../../../../convex/hallPollContract";
import { readCredential } from "../guest-credential";
import { rankHallCandidates } from "../hall-poll";
import { AssemblyDeputyBallot } from "../member-rating";
import { PersonalGrades } from "../personal-rating-board";
import { RatingRanking } from "../rang-lista/rating-ranking";
import { RoomStandingsTable } from "../rang-lista/standings-table";

import { Turnstile } from "../turnstile";
import { modelDeputyCameraHref } from "@/lib/assembly-navigation";
import {
  hallResultsConfigured,
  hallTurnstileKey,
  hallVotingConfigured,
  useHallVoting,
} from "../use-hall-voting";

const VotingRankingCards = lazy(() => import("./voting-ranking-cards"));
const modelOrigin = new URL(assemblyModelHref).origin;

const destinations = [
  { view: "hall", label: "Централни хол" },
  { view: "office", label: "Кабинет председника" },
  { view: "rankings", label: "Табела посланика" },
  { view: "personal", label: "Моје оцене" },
] as const;

function noSceneEffect() {}

function modelDeputyLink(memberId: string, name: string) {
  return (
    <a
      className="text-link underline"
      href={modelDeputyCameraHref(memberId)}
      target="_blank"
      rel="noopener"
    >
      {name}
    </a>
  );
}

function RoomBallot({
  room,
  direct = false,
  candidate,
}: {
  room: PollRoom;
  direct?: boolean;
  candidate?: string;
}) {
  const voting = useHallVoting(hallResultsConfigured, true, room);
  const { poll, unavailable, voteCounts, ownVote, pendingVote, notice } =
    voting;
  const [choice, setChoice] = useState(candidate ?? "");
  const lastRequest = useRef(-1);
  const canVote = voting.open && hallVotingConfigured && !unavailable;
  const receive = useEffectEvent((event: MessageEvent) => {
    if (
      event.source !== window.parent ||
      event.origin !== modelOrigin ||
      event.data?.type !== `assembly-${room}-vote`
    )
      return;
    const optionId = event.data.candidate;
    const requestId = event.data.requestId ?? (candidate ? 0 : undefined);
    if (
      !Number.isSafeInteger(requestId) ||
      requestId <= lastRequest.current ||
      !canVote ||
      voting.locked ||
      pendingVote ||
      !poll ||
      poll.id !== event.data.pollId ||
      (candidate && optionId !== candidate) ||
      !poll.options.some((o) => o.id === optionId)
    )
      return;
    lastRequest.current = requestId;
    setChoice(optionId);
    voting.vote(
      optionId,
      (target) => window.parent.postMessage({
        type: `assembly-${room}-optimistic`, pollId: target.pollId, optionId, requestId,
      }, modelOrigin),
      (target, ownVote) => window.parent.postMessage({
        type: `assembly-${room}-rollback`, pollId: target.pollId, ownVote, requestId,
      }, modelOrigin),
    );
  });
  const wasLocked = useRef(false);
  const pollId = poll?.id;
  const resultsVersion = poll?.resultsVersion;
  const remaining = voting.locked ? voting.timer : undefined;
  const verifying = voting.verifying;
  const error = notice?.kind === "error" ? notice.message : undefined;
  useEffect(() => {
    if (!direct) return;
    const listener = (event: MessageEvent) => receive(event);
    window.addEventListener("message", listener);
    return () => window.removeEventListener("message", listener);
  }, [direct]);
  useEffect(() => {
    if (!direct) return;
    const expired = wasLocked.current && !remaining;
    wasLocked.current = !!remaining;
    const status: RoomBallotStatus = {
      type: `assembly-${room}-status`,
      pollId,
      open: canVote,
      pending: Boolean(pendingVote),
      timer: remaining,
      ownVote,
      verifying,
      error,
      counts: voteCounts,
      resultsVersion,
    };
    window.parent.postMessage(
      { ...status, attention: canVote && (verifying || Boolean(error)), expired },
      modelOrigin,
    );
  }, [direct, room, pollId, canVote, pendingVote, remaining, ownVote, verifying, error, voteCounts, resultsVersion]);
  useEffect(() => {
    if (direct && candidate && canVote)
      window.parent.postMessage({ type: `assembly-${room}-ready` }, modelOrigin);
  }, [direct, candidate, canVote, room]);
  if (direct && !canVote) return null;
  if (unavailable || !hallResultsConfigured)
    return <p role="status">Подаци о анкети тренутно нису доступни.</p>;
  if (poll === undefined) return <p role="status">Учитавање анкете…</p>;
  if (poll === null) return <p role="status">Анкета тренутно није отворена.</p>;

  const selected = poll.options.some((option) => option.id === choice)
    ? choice
    : "";
  const options = poll.options.map(({ id, label }) => ({ value: id, label }));
  const results = rankHallCandidates(
    poll.options.map(({ id, label, votes }) => ({
      id,
      name: label,
      portraitId: id,
      votes: voteCounts?.[id] ?? votes,
    })),
  );
  const locked = voting.locked;

  return (
    <section className="grid gap-4" aria-label="Анкета">
      <h2>{poll.question}</h2>
      {direct && selected && <p>{options.find((o) => o.value === selected)?.label}</p>}
      {!direct && canVote && !locked && (
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (selected && !locked && !pendingVote)
              voting.vote(selected, noSceneEffect, noSceneEffect);
          }}
        >
          <label htmlFor="assembly-poll-candidate">Кандидат</label>
          <Select
            items={options}
            value={selected}
            onValueChange={(value) => setChoice(value ?? "")}
            disabled={locked || Boolean(pendingVote)}
          >
            <SelectTrigger id="assembly-poll-candidate">
              <SelectValue placeholder="Изаберите кандидата" />
            </SelectTrigger>
            <SelectContent>
              {options.map(({ value, label }) => (
                <SelectItem value={value} key={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="submit"
            disabled={!selected || locked || Boolean(pendingVote)}
          >
            {pendingVote ? "Бележи се глас…" : "Гласај"}
          </Button>
        </form>
      )}
      {voting.verifying && hallTurnstileKey && (
        <Turnstile
          siteKey={hallTurnstileKey}
          action={hallVoteAction}
          onToken={voting.confirmChallenge}
          onFailure={voting.failChallenge}
        />
      )}
      {poll.status !== "open" && (
        <p role="status">
          {poll.status === "finished"
            ? "Анкета је завршена."
            : poll.status === "paused"
              ? "Гласање је паузирано."
              : "Анкета тренутно није отворена."}
        </p>
      )}
      {poll.status === "open" && !hallVotingConfigured && (
        <p role="status">Гласање тренутно није доступно.</p>
      )}
      {locked && (
        <p role="status">
          {ownVote
            ? "Ваш глас је забележен. "
            : "Са ове мреже већ је забележен глас. "}
          Можете поново гласати за {voting.timer}.
        </p>
      )}
      {notice?.kind === "error" && <p role="alert">{notice.message}</p>}
      {!direct && (
        <Suspense fallback={<p role="status">Учитавање…</p>}>
          <VotingRankingCards poll={poll}>
            <RoomStandingsTable rows={results} />
          </VotingRankingCards>
        </Suspense>
      )}
    </section>
  );
}

function panelFromSearch(
  search: ReturnType<typeof useSearchParams>,
): Panel | null {
  const view = search.get("view");
  if (view === "hall" || view === "office")
    return { view, candidate: search.get("candidate") ?? undefined };
  if (view === "rating" || view === "warning")
    return { view, deputy: search.get("deputy") ?? "" };
  return view === "personal" || view === "rankings" ? { view } : null;
}

export function AssemblyVotingPanel({
  term,
  members,
}: {
  term: number;
  members: { id: string; name: string }[];
}) {
  const search = useSearchParams();
  const target = panelFromSearch(search);
  const [storageAccess, setStorageAccess] = useState<{
    embedded: boolean;
    allowed: boolean;
  } | null>(null);

  useEffect(() => {
    const embedded = window.self !== window.top;
    let active = true;

    async function canUseStorage() {
      void window.localStorage.length;
      // WebKit can report blocked cookies even when an existing localStorage credential is readable.
      return (
        !embedded ||
        Boolean(readCredential()) ||
        !document.hasStorageAccess ||
        (await document.hasStorageAccess())
      );
    }

    void canUseStorage()
      .catch(() => false)
      .then((allowed) => {
        if (active) setStorageAccess({ embedded, allowed });
      });

    return () => {
      active = false;
    };
  }, []);

  const embedded = storageAccess?.embedded ?? false;
  const contentRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = contentRef.current;
    if (!embedded || !element) return;
    const origin = new URL(assemblyModelHref).origin;
    const observer = new ResizeObserver(() => {
      window.parent.postMessage(
        {
          type: "assembly-voting-height",
          height: element.getBoundingClientRect().height,
        },
        origin,
      );
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [embedded]);

  const heading =
    destinations.find(({ view }) => view === target?.view)?.label ??
    "Гласање у Народној скупштини";
  const needsStorage = target && target.view !== "rankings";
  const member =
    target?.view === "rating" || target?.view === "warning"
      ? members.find(({ id }) => id === target.deputy)
      : undefined;
  let content;
  if (!target) {
    content = (
      <nav
        className="assembly-voting-panel-links"
        aria-label="Гласање и резултати"
      >
        {destinations.map(({ view, label }) => (
          <a
            key={view}
            className="text-link"
            href={assemblyVotingPanelPath + "?view=" + view}
          >
            {label}
          </a>
        ))}
      </nav>
    );
  } else if (needsStorage && !storageAccess) {
    content = <p role="status">Учитавање…</p>;
  } else if (needsStorage && !storageAccess?.allowed) {
    content = (
      <p role="status">
        {embedded ? (
          <a className="text-link" target="_top" href={window.location.href}>
            Настави на главном сајту
          </a>
        ) : (
          "Прегледач не дозвољава чување података потребних за гласање."
        )}
      </p>
    );
  } else if (target.view === "hall" || target.view === "office") {
    content = (
      <RoomBallot
        key={target.view}
        direct={embedded && search.get("mode") === "submit"}
        room={target.view}
        candidate={target.candidate}
      />
    );
  } else if (target.view === "rankings") {
    content = (
      <RatingRanking
        term={term}
        members={members}
        renderName={modelDeputyLink}
      />
    );
  } else if (target.view === "personal") {
    content = (
      <PersonalGrades
        members={members}
        onVisit={noSceneEffect}
        renderName={modelDeputyLink}
      />
    );
  } else {
    content = member ? (
      <AssemblyDeputyBallot
        key={member.id + target.view}
        member={member}
        term={term}
        warning={target.view === "warning"}
        onRatingMessage={
          embedded
            ? (rating) =>
                window.parent.postMessage(
                  rating,
                  new URL(assemblyModelHref).origin,
                )
            : undefined
        }
      />
    ) : (
      <p role="status">Посланик није пронађен.</p>
    );
  }
  return (
    <main
      ref={contentRef}
      id="main"
      className={
        embedded
          ? "assembly-voting-frame assembly-standings-dialog assembly-seat-ranking"
          : "institution-page assembly-voting-frame"
      }
      data-embedded={embedded || undefined}
    >
      {!embedded && <h1>{heading}</h1>}
      {target?.view === "personal" || target?.view === "rankings" ? (
        <Suspense fallback={<p role="status">Учитавање…</p>}>
          <VotingRankingCards>{content}</VotingRankingCards>
        </Suspense>
      ) : (
        content
      )}
    </main>
  );
}
