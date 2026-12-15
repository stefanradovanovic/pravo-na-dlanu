import ReactMarkdown from "react-markdown";
import { SourceLink } from "@/components/source-link";
import remarkGfm from "remark-gfm";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import { ArrowUpRight, BookOpen, Info, Scale } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import type { ReactNode } from "react";
import { ReaderControl, type ReaderControlProps } from "@/reader/controls";
import {
  categoryLabel,
  lawPath,
  type RegistryRecord,
} from "@/lib/registry-types";
import { siteUrl } from "@/lib/social-metadata";
import {
  articleHeadings,
  normalizeArticleHeadings,
} from "@/lib/document-navigation";
import { articleNavigationEntries } from "@/lib/article-navigation-entries";
import { normalizeDocumentTitle } from "@/lib/document-presentation";
import { remarkArticleSubtitles } from "@/lib/article-subtitles";
const legalTextSchema = {
  ...defaultSchema,
  attributes: {
    ...defaultSchema.attributes,
    span: [
      ...(defaultSchema.attributes?.span ?? []),
      ["className", "article-subtitle"],
    ],
  },
};
export function FullLawDocument({
  record,
  markdown,
  renderControl = (props) => <ReaderControl {...props} />,
}: {
  record: RegistryRecord;
  markdown: string;
  renderControl?: (props: ReaderControlProps) => ReactNode;
}) {
  const sourceOnly = record.textStatus === "source-only";
  const titledMarkdown = normalizeDocumentTitle(markdown, record.title);
  const displayMarkdown = normalizeArticleHeadings(titledMarkdown);
  const headings = articleHeadings(titledMarkdown);
  const navigation = articleNavigationEntries(
    headings,
    displayMarkdown,
    record,
  );
  const anchors = new Map(headings.map((heading) => [heading.line, heading]));
  const version = record.citation;
  const citation = version.startsWith(record.title)
    ? version.slice(record.title.length).replace(/^:\s*/, "")
    : version;
  return (
    <main id="main" className="reader full-document">
      <aside className="reader-sidebar">
        {renderControl({ kind: "back" })}
        {navigation.length > 0 &&
          renderControl({ kind: "navigation", headings: navigation })}
      </aside>
      <div className="reader-main">
        <div className="document-toolbar">
          <div className="document-breadcrumb">
            <BookOpen size={16} />
            <span>
              Прописи / {record.categories.map(categoryLabel).join(" · ")}
            </span>
          </div>
          <div className="document-tools">
            {!sourceOnly && renderControl({ kind: "settings" })}
            {renderControl({ kind: "actions", printable: true })}
          </div>
        </div>
        <div className="reader-heading">
          <Scale aria-hidden="true" size={44} strokeWidth={1.25} />
          <h1>{record.title}</h1>
        </div>
        {sourceOnly ? (
          <section className="pdf-source">
            <BookOpen size={32} />
            <h2>
              {record.sourceIssue
                ? "Текст још није доступан у збирци"
                : "Прочитајте закон у изворном издању"}
            </h2>
            <p>
              Засебан, поуздан текст закона још није преписан у нашу збирку и
              није обухваћен претрагом целог текста. Број после цртице у
              библиографској објави означава почетну штампану страну; број PDF
              стране може бити другачији.
            </p>
            <p>{record.citation}</p>
            <a
              className={buttonVariants({ variant: "default" })}
              href={record.sourceUrl}
              target="_blank"
              rel="noreferrer"
            >
              Отвори запис у ПИС-у <ArrowUpRight size={16} />
            </a>
          </section>
        ) : (
          <div className="law-reading-layout">
            {headings.length > 0 &&
              renderControl({
                kind: "share",
                title: record.title,
                url: siteUrl(lawPath(record)),
              })}
            <article
              id="tekst-zakona"
              className="legal-text complete-legal-text"
            >
              <ReactMarkdown
                remarkPlugins={[remarkGfm, remarkArticleSubtitles]}
                rehypePlugins={[rehypeRaw, [rehypeSanitize, legalTextSchema]]}
                components={{
                  h2: ({ children, node }) => {
                    const heading = anchors.get(
                      node?.position?.start.line ?? -1,
                    );
                    return (
                      <h2 id={heading?.id} tabIndex={heading ? -1 : undefined}>
                        {heading ? (
                          <span
                            className="reader-article-number"
                            data-label={heading.label}
                          >
                            <a
                              className="article-permalink"
                              href={`#${heading.id}`}
                              aria-label={`Линк: ${heading.label}`}
                            >
                              {Array.isArray(children) ? children[0] : children}
                            </a>
                          </span>
                        ) : (
                          children
                        )}
                        {heading &&
                          Array.isArray(children) &&
                          children.slice(1)}
                      </h2>
                    );
                  },
                  a: ({ children, href }) => (
                    <SourceLink href={href}>{children}</SourceLink>
                  ),
                  img: ({ alt, src }) => (
                    <a
                      href={typeof src === "string" ? src : record.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      [{alt || "Слика или графички прилог — отвори извор"}]
                    </a>
                  ),
                }}
              >
                {displayMarkdown}
              </ReactMarkdown>
            </article>
          </div>
        )}
        <details className="document-source" open={sourceOnly}>
          <summary>Извор и подаци о документу</summary>
          <div className="reader-meta">
            <span title="Правно-информациони систем Републике Србије">
              ПИС РС
            </span>
            <Badge variant="outline">
              {sourceOnly
                ? record.sourceIssue
                  ? "Текст захтева проверу"
                  : "Извор у PDF издању"
                : record.transcription
                  ? "Препис из службеног гласила"
                  : "Цео HTML текст ПИС-а"}
            </Badge>
            <span>
              Преузето{" "}
              {new Date(
                record.transcription?.fetchedAt ?? record.fetchedAt,
              ).toLocaleDateString("sr-RS", {
                timeZone: "Europe/Belgrade",
              })}
            </span>
          </div>
          <p className="source-version">{citation}</p>
          <div className="source-banner">
            <Info size={18} />
            <div>
              <span className="sr-only">
                Правно-информациони систем Републике Србије
              </span>
              <small>
                {record.sourceNote ??
                  (sourceOnly
                    ? "Оригинално службено гласило може садржати више аката. Овај запис представља само наведени закон."
                    : "Пренет је цео доступни HTML текст ПИС-а, укључујући напомене извора. Прилози и слике остају на извору.")}{" "}
                Датум преузимања не представља правну потврду важења.
              </small>
            </div>
            <a
              href={record.transcription?.sourceUrl ?? record.sourceUrl}
              target="_blank"
              rel="noreferrer"
            >
              Провери извор <ArrowUpRight size={14} />
            </a>
          </div>
        </details>
      </div>
    </main>
  );
}
