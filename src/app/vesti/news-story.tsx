import { Fragment, useState } from "react";
import { ArrowRight, Bookmark, ChevronDown, Share2 } from "lucide-react";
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

function StoryDetails({ story, others }: { story: Story; others: Story[] }) {
  return (
    <div className="news-details">
      <div className="news-detail-bar">
        <Sources story={story} />
      </div>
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
  const [expanded, setExpanded] = useState(false);
  const [notice, setNotice] = useState("");
  const [fallback, setFallback] = useState("");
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
        {others.length || story.summary ? (
          <details
            onToggle={(e) => {
              const open = e.currentTarget.open;
              setExpanded(open);
              if (open) opened();
            }}
          >
            <summary>
              <h4>
                {story.headline.slice(0, story.headline.lastIndexOf(" ") + 1)}
                <span className="news-last-word">
                  {story.headline.slice(story.headline.lastIndexOf(" ") + 1)}
                  {others.length > 0 && (
                    <ChevronDown size={15} aria-hidden="true" />
                  )}
                </span>
              </h4>
            </summary>
            {expanded && <StoryDetails story={story} others={others} />}
          </details>
        ) : (
          <h4>{story.headline}</h4>
        )}
        {!expanded && <Sources story={story} />}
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
