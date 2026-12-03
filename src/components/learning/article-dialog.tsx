"use client";
import { SourceLink } from "@/components/source-link";
import { useState } from "react";
import { BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { LearningSource } from "@/lib/learning";

function showArticle(page: Document, article: number) {
  const heading = page.querySelector(`.complete-legal-text > #clan-${article}`);
  if (!heading) return false;

  const blocks: Element[] = [];
  for (
    let block = heading.nextElementSibling;
    block;
    block = block.nextElementSibling
  ) {
    if (block.matches("h1, h2, h3, h4, h5, h6")) break;
    blocks.push(block);
  }
  // PIS can put the next section caption and its Gazette note before its heading.
  let end = blocks.length;
  for (let i = end - 1; i >= 0 && blocks[i].matches("p"); i--) {
    const text = blocks[i].textContent.trim();
    if (/^\*+Службени гласник/u.test(text)) continue;
    if (
      !/^(?:(?:[IVXLCDM]+|\d+)[.)]\s+)?\p{Lu}[\p{L}\d\s,()–—-]*$/u.test(text) &&
      !/^Брисан је назив /u.test(text)
    )
      break;
    end = i;
  }
  for (const block of [heading, ...blocks.slice(0, end)]) {
    block.setAttribute("data-quiz-article", "");
  }
  page.documentElement.classList.add("quiz-law-page");
  page.defaultView?.scrollTo(0, 0);
  return true;
}

export function ArticleDialog({ source }: { source: LearningSource }) {
  const [open, setOpen] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const title = `Члан ${source.article}`;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setUnavailable(false);
        setOpen(next);
      }}
    >
      <DialogTrigger render={<Button variant="outline" />}>
        <BookOpen aria-hidden="true" /> Прочитај члан {source.article}
      </DialogTrigger>
      <DialogContent className="learning-article-dialog" initialFocus="content">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{source.title}</DialogDescription>
        </DialogHeader>
        {unavailable && (
          <p>
            Преглед члана није доступан.{" "}
            <SourceLink className="text-link" href={source.href}>
              Отвори члан у закону
            </SourceLink>
          </p>
        )}
        {open && !unavailable && (
          <iframe
            title={`${source.title} — ${title}`}
            src={source.href}
            onLoad={(event) => {
              const page = event.currentTarget.contentDocument;
              if (!page || !showArticle(page, source.article)) {
                setUnavailable(true);
                return;
              }
              event.currentTarget.dataset.ready = "";
              // Escape inside a frame does not bubble to the parent dialog.
              page.addEventListener("keydown", (key) => {
                if (key.key === "Escape") {
                  key.preventDefault();
                  setOpen(false);
                }
              });
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
