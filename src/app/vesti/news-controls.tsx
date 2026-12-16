import { TopicAlerts } from "./topic-alerts";
import { Bookmark, Check, Star, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { topics, type Topic } from "@/lib/news";

export type Filter = Topic | "Све" | "Сачувано" | "Пратим";

export function NewsControls({
  filter,
  select,
  query,
  search,
  following,
  follow,
  saved,
}: {
  filter: Filter;
  select: (filter: Filter) => void;
  query: string;
  search: (value: string) => void;
  following: string[];
  follow: (value: Topic) => void;
  saved: number;
}) {
  const topic = topics.find((t) => t === filter);
  const follows = topic && following.includes(topic);
  return (
    <div className="news-controls">
      <div className="news-tools">
        <Input
          type="search"
          aria-label="Претражи вести"
          placeholder="Претражи вести"
          value={query}
          onChange={(e) => search(e.currentTarget.value)}
        />
        <Button
          variant={filter === "Пратим" ? "default" : "outline"}
          aria-label="Пратим"
          title="Пратим"
          aria-pressed={filter === "Пратим"}
          onClick={() => select(filter === "Пратим" ? "Све" : "Пратим")}
        >
          <Star />
          <span className="news-tool-text">Пратим</span>
        </Button>
        <Button
          variant={filter === "Сачувано" ? "default" : "outline"}
          aria-label="Сачувано"
          title="Сачувано"
          aria-pressed={filter === "Сачувано"}
          onClick={() => select(filter === "Сачувано" ? "Све" : "Сачувано")}
        >
          <Bookmark />
          <span className="news-tool-text">Сачувано {saved || ""}</span>
        </Button>
      </div>
      <div className="news-topics" aria-label="Теме вести">
        {(["Све", ...topics] as const).map((t) => (
          <Button
            key={t}
            size="sm"
            variant={filter === t ? "default" : "ghost"}
            aria-pressed={filter === t}
            onClick={() => select(t)}
          >
            {t}
          </Button>
        ))}
      </div>
      {topic && (
        <Button
          size="sm"
          variant="outline"
          aria-pressed={!!follows}
          onClick={() => follow(topic)}
        >
          {follows ? <Check /> : <Plus />}
          {follows ? "Пратим тему" : "Прати тему"} „{topic}“
        </Button>
      )}
      {filter === "Пратим" && following.length > 0 && (
        <small>Теме које пратиш · {following.join(" · ")}</small>
      )}
      <TopicAlerts
        following={following}
        visible={!!follows || (filter === "Пратим" && following.length > 0)}
      />
    </div>
  );
}
