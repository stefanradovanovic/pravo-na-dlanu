"use client";

import { ArticleNavigation } from "@/components/article-navigation";
import { ArticleShare } from "@/components/article-share";
import { DocumentActions } from "@/components/document-actions";
import { ReaderSettings } from "@/components/reader-settings";
import { ReaderBackLink } from "@/components/reader-back-link";
import type { ArticleNavigationEntry } from "@/lib/article-navigation-entries";

export type ReaderControlProps =
  | { kind: "share"; title: string; url: string }
  | { kind: "navigation"; headings: ArticleNavigationEntry[] }
  | { kind: "actions"; printable: boolean }
  | { kind: "settings" }
  | { kind: "back" };

/** Only reader controls are hydrated; the legal text never enters this tree. */
export function ReaderControl(props: ReaderControlProps) {
  switch (props.kind) {
    case "share":
      return <ArticleShare title={props.title} url={props.url} />;
    case "navigation":
      return <ArticleNavigation headings={props.headings} />;
    case "actions":
      return <DocumentActions printable={props.printable} />;
    case "settings":
      return <ReaderSettings />;
    case "back":
      return <ReaderBackLink />;
  }
}
