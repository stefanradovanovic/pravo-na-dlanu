"use client";
import { useEffect, useState } from "react";
import { ImagePlus, Quote } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  articlePassages,
  passageLink,
  citation,
  type ShareArticle,
} from "@/lib/article-sharing";

function selectedPassage(title: string, url: string) {
  const selection = window.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  const root = document.getElementById("tekst-zakona");
  if (!root?.contains(range.commonAncestorContainer)) return null;
  function block(node: Node) {
    while (node.parentNode && node.parentNode !== root) node = node.parentNode;
    return node instanceof HTMLElement && node.matches("p,ul,ol,blockquote")
      ? node
      : null;
  }
  const first = block(range.startContainer),
    last = block(range.endContainer);
  if (!first || !last) return null;
  function owner(el: Element) {
    let h = el.previousElementSibling;
    while (h && !h.matches("h1,h2,h3,h4,h5,h6")) h = h.previousElementSibling;
    return h;
  }
  const heading = owner(first);
  if (!heading?.id || heading !== owner(last)) return null;
  const label = heading.querySelector<HTMLElement>(".reader-article-number")
    ?.dataset.label;
  const text = selection.toString().replace(/\s+/gu, " ").trim();
  if (!label || !text) return null;
  const source =
    first === last
      ? articlePassages(heading).find(
          (p) => p.text === first.textContent?.replace(/\s+/gu, " ").trim(),
        )
      : undefined;
  return {
    title,
    url: url + "#" + heading.id,
    label,
    passages: [{ text, paragraph: source?.paragraph }],
  };
}

export function ShareSelection({
  title,
  url,
  onOpen,
}: {
  title: string;
  url: string;
  onOpen: (article: ShareArticle) => void;
}) {
  const [selected, setSelected] = useState<ShareArticle | null>(null);
  const [status, setStatus] = useState("");
  useEffect(() => {
    let timer: number;
    function update() {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        setSelected(selectedPassage(title, url));
        setStatus("");
      }, 130);
    }
    document.addEventListener("selectionchange", update);
    return () => {
      document.removeEventListener("selectionchange", update);
      window.clearTimeout(timer);
    };
  }, [title, url]);
  if (!selected) return null;
  const article = selected;
  async function copy() {
    try {
      await navigator.clipboard.writeText(
        citation(article, article.passages[0]) +
          "\n" +
          passageLink(article, article.passages[0]),
      );
      setStatus("Цитат је копиран");
    } catch {
      setStatus("Копирајте означени текст ручно.");
    }
  }
  return (
    <div
      role="group"
      aria-label="Означени текст"
      className="share-selection"
      onMouseDown={(event) => event.preventDefault()}
    >
      <Button size="sm" variant="ghost" onClick={copy}>
        <Quote />
        Копирај цитат
      </Button>
      <Button
        size="sm"
        onClick={() => {
          window.getSelection()?.removeAllRanges();
          setSelected(null);
          onOpen(article);
        }}
      >
        <ImagePlus />
        Направи слику
      </Button>
      {status && <span role="status">{status}</span>}
    </div>
  );
}
