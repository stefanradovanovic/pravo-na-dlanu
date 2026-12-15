import { useState } from "react";
import { Bookmark, Check, ChevronDown, Link2, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { related, ago, type Story } from "@/lib/news";
import { reportTime, sourceLinks } from "@/lib/timeline-view";

function Actions({ story, all }: { story: Story; all: Story[] }) {
  const [notice, setNotice] = useState("");
  const [fallback, setFallback] = useState("");
  const url = new URL("/vesti#" + story.id, location.origin).href;
  const others = related(story, all);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setNotice("Веза је копирана.");
    } catch {
      setFallback(url);
      setNotice("Копирај везу испод.");
    }
  }
  async function share() {
    if (!navigator.share) {
      setFallback(url);
      setNotice("Подели ову везу.");
      return;
    }
    try {
      await navigator.share({
        title: story.headline,
        text: story.headline,
        url,
      });
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError"))
        setFallback(url);
    }
  }
  return (
    <div className="news-details">
      {story.automatic && (
        <small>
          Аутоматски пренет наслов извора. Датум се односи на објаву.
        </small>
      )}
      {story.summary && <p>{story.summary}</p>}
      <ul
        aria-label="Извори"
        dangerouslySetInnerHTML={{ __html: sourceLinks(story.sources, true) }}
      />
      <div className="news-buttons">
        <Button variant="outline" size="sm" onClick={copy}>
          {notice === "Веза је копирана." ? <Check /> : <Link2 />}Копирај везу
        </Button>
        <Button variant="ghost" size="sm" onClick={share}>
          <Share2 />
          Подели
        </Button>
      </div>
      <small aria-live="polite">{notice}</small>
      {fallback && <a href={fallback}>{fallback}</a>}
      {others.length > 0 && (
        <>
          <strong>Повезане вести</strong>
          {others.map((s) => (
            <a key={s.id} href={"/vesti#" + s.id}>
              {s.headline}
            </a>
          ))}
        </>
      )}
    </div>
  );
}

export function NewsStory({
  story,
  all,
  minutes,
  saved,
  read,
  save,
  opened,
  fresh,
}: {
  story: Story;
  all: Story[];
  minutes?: number;
  saved: boolean;
  read: boolean;
  save: () => void;
  opened: () => void;
  fresh: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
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
        <details
          onToggle={(e) => {
            const open = e.currentTarget.open;
            setExpanded(open);
            if (open) opened();
          }}
        >
          <summary>
            <h4>
              {story.headline}
              <ChevronDown size={15} aria-hidden="true" />
            </h4>
          </summary>
          {expanded && <Actions story={story} all={all} />}
        </details>
        {!expanded && (
          <div className="news-meta">
            {minutes !== undefined && <small>{ago(minutes)}</small>}
            <ul
              aria-label="Извори"
              dangerouslySetInnerHTML={{
                __html: sourceLinks(story.sources, false),
              }}
            />
          </div>
        )}
      </div>
      <div className="news-bookmark">
        <Button
          size="icon"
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
