import { Bookmark } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const orders = ["Најновије", "Најпопуларније"] as const;
export type Order = (typeof orders)[number];
export type Filter = "Све" | "Сачувано";

export function NewsControls({
  order,
  setOrder,
  latest,
  filter,
  select,
  query,
  search,
  saved,
}: {
  order: Order;
  setOrder: (value: Order) => void;
  latest: boolean;
  filter: Filter;
  select: (filter: Filter) => void;
  query: string;
  search: (value: string) => void;
  saved: number;
}) {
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
      {latest && (
        <div className="news-topics" role="group" aria-label="Редослед вести">
          {orders.map((t) => (
            <Button
              key={t}
              size="sm"
              variant={order === t ? "default" : "ghost"}
              aria-pressed={order === t}
              onClick={() => setOrder(t)}
            >
              {t}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
