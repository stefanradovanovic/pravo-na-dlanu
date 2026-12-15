"use client";

import { useEffect, useState, useRef, type ReactPortal } from "react";
import { createPortal } from "react-dom";
import {
  ChevronLeft,
  ChevronRight,
  Share2,
  Link2,
  Quote,
  Download,
} from "lucide-react";
import { ShareSelection } from "./share-selection";
import { ShareSeries } from "./share-series";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import type { ArticleCards, CardFormat } from "@/lib/article-card";
import { shareUrl } from "@/lib/share-preview";
import { Textarea } from "@/components/ui/textarea";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  articlePassages,
  passageLink,
  citation,
  shareReference,
  type ShareArticle,
} from "@/lib/article-sharing";

export function ArticleShare({ title, url }: { title: string; url: string }) {
  const [buttons, setButtons] = useState<ReactPortal[]>([]);
  const [article, setArticle] = useState<ShareArticle | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const text = document.getElementById("tekst-zakona");
    if (!text) return;
    // Mount once after hydration. Only inspect an article's paragraphs when it is shared.
    const frame = requestAnimationFrame(() => {
      const numbers = text.querySelectorAll<HTMLElement>(
        ":scope > h2[id] > .reader-article-number",
      );
      setButtons(
        Array.from(numbers, (number) => {
          const heading = number.parentElement!;
          const label = number.dataset.label!;
          return createPortal(
            <button
              type="button"
              className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
              aria-label={"Подели: " + label}
              aria-haspopup="dialog"
              onClick={(event) => {
                trigger.current = event.currentTarget;
                setArticle({
                  title,
                  url: url + "#" + heading.id,
                  label,
                  passages: articlePassages(heading),
                });
              }}
            >
              <Share2 aria-hidden="true" />
            </button>,
            number,
            heading.id,
          );
        }),
      );
    });
    return () => cancelAnimationFrame(frame);
  }, [title, url]);
  return (
    <>
      {buttons}
      {!article && (
        <ShareSelection
          title={title}
          url={url}
          onOpen={(a) => {
            trigger.current = null;
            setArticle(a);
          }}
        />
      )}
      <Dialog
        open={!!article}
        onOpenChange={(open) => {
          if (!open) setArticle(null);
        }}
      >
        <DialogContent
          className="article-share"
          finalFocus={() => trigger.current}
        >
          {article && <ShareDialog article={article} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

const formats = [
  { value: "portrait", label: "Post · 4:5" },
  { value: "square", label: "Square · 1:1" },
  { value: "story", label: "Story · 9:16" },
] as const;
function ShareDialog({ article }: { article: ShareArticle }) {
  const [format, setFormat] = useState<CardFormat>("portrait");
  const [index, setIndex] = useState(0);
  const [message, setMessage] = useState("");
  const [manual, setManual] = useState("");
  const passage = article.passages[index];
  const reference = shareReference(article, passage);
  const quote = citation(article, passage);
  const target = passageLink(article, passage);
  const link = shareUrl(target);
  const options = article.passages.map((p, i) => ({
    value: String(i),
    label: p.paragraph ? "Став " + p.paragraph : "Цитат " + (i + 1),
  }));
  function select(i: number) {
    setIndex(i);
    setMessage("");
    setManual("");
  }
  async function copy(value: string) {
    setManual("");
    try {
      await navigator.clipboard.writeText(value);
      setMessage(value === link ? "Линк је копиран" : "Цитат је копиран");
    } catch {
      setManual(value);
      setMessage("Означите и копирајте текст испод.");
    }
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle>Подели члан</DialogTitle>
        <DialogDescription className={passage ? "sr-only" : undefined}>
          {article.title} · {reference}
        </DialogDescription>
      </DialogHeader>
      {passage && (
        <>
          <div className="share-options">
            {options.length > 1 && (
              <Select
                value={String(index)}
                items={options}
                onValueChange={(value) => {
                  if (value !== null) select(Number(value));
                }}
              >
                <SelectTrigger
                  size="sm"
                  aria-label={
                    passage.paragraph ? "Изабери став" : "Изабери цитат"
                  }
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {options.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Select
              value={format}
              items={[...formats]}
              onValueChange={(v) => {
                const choice = formats.find((f) => f.value === v);
                if (choice) setFormat(choice.value);
              }}
            >
              <SelectTrigger size="sm" aria-label="Формат слике">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {formats.map((f) => (
                  <SelectItem key={f.value} value={f.value}>
                    {f.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <CardPreview
            key={format + index}
            format={format}
            article={article}
            index={index}
            onError={setMessage}
          />
        </>
      )}
      <div className="share-actions">
        <Button size="sm" variant="outline" onClick={() => copy(link)}>
          <Link2 />
          Копирај линк
        </Button>
        {passage && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => copy(quote + "\n" + target)}
          >
            <Quote />
            Копирај цитат
          </Button>
        )}
      </div>
      <div role="status">{message}</div>
      {manual && (
        <Textarea
          aria-label="Текст за копирање"
          readOnly
          value={manual}
          onFocus={(e) => e.currentTarget.select()}
          rows={4}
        />
      )}
    </>
  );
}

function CardPreview({
  format,
  article,
  index,
  onError,
}: {
  article: ShareArticle;
  index: number;
  format: CardFormat;
  onError: (message: string) => void;
}) {
  const [cards, setCards] = useState<ArticleCards | null>(null);
  const [page, setPage] = useState(0);
  const [error, setError] = useState(false);
  const passage = article.passages[index];
  useEffect(() => {
    let cancelled = false;
    import("@/lib/article-card")
      .then(({ articleCards }) => articleCards(article, passage, format))
      .then((result) => {
        if (!cancelled) setCards(result);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [article, passage, format]);
  const [image, setImage] = useState<{
    url: string;
    file: File;
    page: number;
  } | null>(null);
  useEffect(() => {
    if (!cards) return;
    let cancelled = false;
    let url = "";
    cards
      .render(page)
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        const suffix = cards.count > 1 ? "-" + (page + 1) : "";
        const file = new File(
          [blob],
          article.url.split("#")[1] + "-" + (index + 1) + suffix + ".png",
          { type: "image/png" },
        );
        setImage({ url, file, page });
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [cards, page, article.url, index]);
  const current = image?.page === page ? image : null;
  const files = current ? [current.file] : [];
  const canShare =
    current &&
    typeof navigator.share === "function" &&
    navigator.canShare?.({ files });
  async function share() {
    onError("");
    try {
      await navigator.share({ files });
    } catch (error) {
      if ((error as Error).name !== "AbortError")
        onError("Дељење није доступно. Преузмите слику.");
    }
  }
  return (
    <>
      {error ? (
        <div className="share-passage">
          <blockquote>„{passage.text}“</blockquote>
          <p role="status">Слика није направљена. Можете копирати цитат.</p>
        </div>
      ) : current ? (
        // The browser creates the PNG locally, without a server image loader.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className={"share-preview share-" + format}
          src={current.url}
          alt={cards?.pageText(page) ?? passage.text}
          width={1080}
          height={cards?.height}
        />
      ) : (
        <div className={"share-preview share-" + format} role="status">
          Припрема слике…
        </div>
      )}
      {cards && cards.count > 1 && (
        <div className="share-picker">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Претходна слика"
            disabled={!page}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft />
          </Button>
          <span aria-live="polite">
            Слика {page + 1} од {cards.count}
          </span>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Следећа слика"
            disabled={page === cards.count - 1}
            onClick={() => setPage(page + 1)}
          >
            <ChevronRight />
          </Button>
        </div>
      )}
      {!error && (
        <div className="share-actions">
          {canShare && (
            <Button size="sm" onClick={share}>
              <Share2 />
              Подели слику
            </Button>
          )}
          {current ? (
            <a
              className={buttonVariants({
                variant: canShare ? "outline" : "default",
                size: "sm",
              })}
              download={current.file.name}
              href={current.url}
            >
              <Download />
              Преузми слику
            </a>
          ) : (
            <Button size="sm" disabled>
              <Download />
              Преузми слику
            </Button>
          )}
        </div>
      )}
      {cards && cards.count > 1 && (
        <ShareSeries
          cards={cards}
          name={article.url.split("#")[1] + "-" + (index + 1) + "-" + format}
        />
      )}
    </>
  );
}
