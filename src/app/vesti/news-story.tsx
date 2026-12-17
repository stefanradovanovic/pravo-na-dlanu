import { Fragment, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ArrowRight, Bookmark, Share2, Pin, PinOff } from "lucide-react";
import { useNewsDiscussion } from "./news-discussion";
import { Button } from "@/components/ui/button";
import type { useNewsPins } from "./use-news";
import { isPinned, type Story } from "@/lib/news";
import { hourHeading, readingLinks, reportTime } from "@/lib/timeline-view";

// A repeated link to the same story does not fire hashchange.
function openRelated(event: React.MouseEvent<HTMLAnchorElement>) {
  const link = event.currentTarget;
  if (
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    link.pathname !== location.pathname
  )
    return;
  const row = document.getElementById(link.hash.slice(1));
  const details = row?.querySelector("details");
  if (details) details.open = true;
}

function Sources({ story }: { story: Story }) {
  return (
    <div
      className="news-sources"
      dangerouslySetInnerHTML={{ __html: readingLinks(story.sources) }}
    />
  );
}

function StoryDetails({
  others,
  children,
}: {
  others: Story[];
  children: React.ReactNode;
}) {
  return (
    <div className="news-details">
      {children}
      {others.length > 0 && (
        <div className="news-related">
          <strong>Повезане вести</strong>
          {others.map((s) => (
            <a key={s.id} href={"/vesti#" + s.id} onClick={openRelated}>
              <ArrowRight size={14} aria-hidden="true" />
              <span>{s.headline}</span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

export function NewsStory({
  story,
  others,
  saved,
  read,
  save,
  opened,
  fresh,
  pins,
}: {
  story: Story;
  others: Story[];
  saved: boolean;
  read: boolean;
  save: () => void;
  opened: () => void;
  fresh: boolean;
  pins?: ReturnType<typeof useNewsPins>;
}) {
  const pinned = !!pins && isPinned(story, pins.ids);
  const canPin = !!pins?.toggle && (story.date >= pins.day || pinned);
  const details = useRef<HTMLDetailsElement>(null);
  const { row, controls, expanded, discussionOpen, onToggle } =
    useNewsDiscussion(story.id, story.mergedIds, (open) => {
      if (details.current && details.current.open !== open) {
        details.current.open = open;
        details.current
          .querySelector("summary")
          ?.focus({ preventScroll: true });
      }
    });
  const [notice, setNotice] = useState("");
  const [fallback, setFallback] = useState("");
  useEffect(() => {
    if (!expanded || discussionOpen) return;
    function closeOutside(event: MouseEvent) {
      const path = event.composedPath();
      if (row.current && path.includes(row.current)) return;
      // The picker can render outside the article in a portal.
      if (
        path.some(
          (node) =>
            node instanceof HTMLElement &&
            node.dataset.reactionStory === story.id,
        )
      )
        return;
      if (!details.current) return;
      const headline = path.find(
        (node): node is HTMLElement =>
          node instanceof HTMLElement && node.matches(".timeline-event summary"),
      );
      const top = headline?.getBoundingClientRect().top;
      details.current.open = false;
      if (headline && top !== undefined) {
        // Restore the collapsed footer before measuring how far the headline moved.
        flushSync(() => onToggle(false));
        const delta = headline.getBoundingClientRect().top - top;
        if (delta) window.scrollBy({ top: delta, behavior: "instant" });
      }
    }
    document.addEventListener("click", closeOutside, true);
    return () => document.removeEventListener("click", closeOutside, true);
  }, [expanded, discussionOpen, row, story.id, onToggle]);

  async function share() {
    const url = new URL("/vesti#" + story.id, location.origin).href;
    setNotice("");
    setFallback("");
    try {
      if (navigator.share) {
        await navigator.share({
          title: story.headline,
          text: story.headline,
          url,
        });
      } else {
        await navigator.clipboard.writeText(url);
        setNotice("Веза је копирана.");
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      setFallback(url);
    }
  }
  const footer = (
    <div className="news-footer">
      <Sources story={story} />
      {!expanded && controls}
    </div>
  );

  return (
    <article
      ref={row}
      id={story.id}
      className="timeline-event"
      data-editor={canPin || undefined}
      data-pinned={pinned || undefined}
      data-read={read || undefined}
      data-new={fresh || undefined}
    >
      <div
        className="news-clock"
        dangerouslySetInnerHTML={{
          __html: reportTime(story.reportedAt, story.estimatedEventTime),
        }}
      />
      <div className="news-body">
        {pinned && (
          <strong
            className="inline-flex items-center gap-1 text-primary"
            title="До 06:00 (српско време)"
          >
            <Pin size={14} /> Закачено
          </strong>
        )}
        <details
          ref={details}
          onToggle={(e) => {
            const open = e.currentTarget.open;
            onToggle(open);
            if (open) opened();
          }}
        >
          <summary>
            <h4>{story.headline}</h4>
          </summary>

          {expanded && footer}
          {expanded && story.summary && (
            <p className="news-summary">{story.summary}</p>
          )}
          {expanded && <StoryDetails others={others}>{controls}</StoryDetails>}
        </details>
        {!expanded && footer}
        <small role="status">{notice}</small>
        {fallback && <a href={fallback}>{fallback}</a>}
      </div>
      <div className="news-buttons">
        {canPin && (
          <Button
            size="icon-xs"
            aria-label={(pinned ? "Откачи" : "Закачи") + " · " + story.headline}
            variant="ghost"
            disabled={pins.busy}
            aria-pressed={pinned}
            title={pinned ? "Откачи" : "Закачи до 06:00 (српско време)"}
            onClick={() => pins.toggle?.(story)}
          >
            {pinned ? <PinOff /> : <Pin />}
          </Button>
        )}

        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={"Подели · " + story.headline}
          title="Подели"
          onClick={share}
        >
          <Share2 />
        </Button>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={
            (saved ? "Уклони из сачуваних" : "Сачувај вест") +
            " · " +
            story.headline
          }
          aria-pressed={saved}
          onClick={save}
        >
          <Bookmark fill={saved ? "currentColor" : "none"} />
        </Button>
      </div>
    </article>
  );
}

export function NewsRows({
  reports,
  related,
  read,
  saved,
  isNew,
  save,
  markRead,
  pins,
  ranked,
}: {
  reports: Story[];
  pins?: ReturnType<typeof useNewsPins>;
  ranked?: boolean;
  related: Map<string, Story[]>;
  read: string[];
  saved: string[];
  isNew?: (story: Story) => boolean;
  save: (id: string, aliases?: string[]) => void;
  markRead: (id: string) => void;
}) {
  return (
    <>
      {reports.map((s, i, reports) => {
        const hour = !ranked && hourHeading(reports, i);
        const ids = [s.id, ...(s.mergedIds ?? [])];
        const wasRead = ids.some((id) => read.includes(id));
        return (
          <Fragment key={s.id}>
            {hour && (
              <h3 className="timeline-hour">
                {s.reportedAt || s.estimatedEventTime ? (
                  <span>{hour}</span>
                ) : (
                  hour
                )}
              </h3>
            )}
            <NewsStory
              key={s.mergedIds?.join(",")}
              pins={pins}
              story={s}
              others={related.get(s.id) ?? []}
              read={wasRead}
              saved={ids.some((id) => saved.includes(id))}
              fresh={isNew?.(s) ?? false}
              save={() => save(s.id, s.mergedIds)}
              opened={() => {
                if (!wasRead) markRead(s.id);
              }}
            />
          </Fragment>
        );
      })}
    </>
  );
}
