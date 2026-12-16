import { Fragment, useEffect, useRef, useState } from "react";
import { ArrowRight, Bookmark, ChevronDown, Share2 } from "lucide-react";
import { useNewsDiscussion } from "./news-discussion";
import { Button } from "@/components/ui/button";
import type { Story } from "@/lib/news";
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
  story,
  others,
  children,
}: {
  story: Story;
  others: Story[];
  children: React.ReactNode;
}) {
  return (
    <div className="news-details">
      {children}
      {story.summary && <p>{story.summary}</p>}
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
}: {
  story: Story;
  others: Story[];
  saved: boolean;
  read: boolean;
  save: () => void;
  opened: () => void;
  fresh: boolean;
}) {
  const details = useRef<HTMLDetailsElement>(null);
  const { row, controls, expanded, onToggle } = useNewsDiscussion(
    story.id,
    (open) => {
      if (details.current && details.current.open !== open) {
        details.current.open = open;
        details.current
          .querySelector("summary")
          ?.focus({ preventScroll: true });
      }
    },
  );
  const [notice, setNotice] = useState("");
  const [fallback, setFallback] = useState("");
  useEffect(() => {
    if (!expanded) return;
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
      if (details.current) details.current.open = false;
    }
    document.addEventListener("click", closeOutside, true);
    return () => document.removeEventListener("click", closeOutside, true);
  }, [expanded, row, story.id]);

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
  return (
    <article
      ref={row}
      id={story.id}
      className="timeline-event"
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
        <details
          ref={details}
          onToggle={(e) => {
            const open = e.currentTarget.open;
            onToggle(open);
            if (open) opened();
          }}
        >
          <summary>
            <h4>
              {story.headline.slice(0, story.headline.lastIndexOf(" ") + 1)}
              <span className="news-last-word">
                {story.headline.slice(story.headline.lastIndexOf(" ") + 1)}
                <ChevronDown size={15} aria-hidden="true" />
              </span>
            </h4>
          </summary>

          {expanded && (
            <StoryDetails story={story} others={others}>
              {controls}
            </StoryDetails>
          )}
        </details>
        {!expanded && (
          <>
            <Sources story={story} />
            {controls}
          </>
        )}
        <small role="status">{notice}</small>
        {fallback && <a href={fallback}>{fallback}</a>}
      </div>
      <div className="news-buttons">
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
}: {
  reports: Story[];
  related: Map<string, Story[]>;
  read: string[];
  saved: string[];
  isNew?: (story: Story) => boolean;
  save: (id: string) => void;
  markRead: (id: string) => void;
}) {
  return (
    <>
      {reports.map((s, i, reports) => {
        const hour = hourHeading(reports, i);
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
              story={s}
              others={related.get(s.id) ?? []}
              read={read.includes(s.id)}
              saved={saved.includes(s.id)}
              fresh={isNew?.(s) ?? false}
              save={() => save(s.id)}
              opened={() => {
                if (!read.includes(s.id)) markRead(s.id);
              }}
            />
          </Fragment>
        );
      })}
    </>
  );
}
