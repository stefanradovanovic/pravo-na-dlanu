import type { ReactNode } from "react";
import type { HierarchyContent } from "@/lib/institution-hierarchy";
import { HierarchyExplorer } from "./hierarchy-explorer";
import "../institutions.css";
import "../institution-directory.css";
import "../court-directory.css";

type Props = {
  header: {
    title: string;
    description: string;
    backHref: string;
    backLabel: string;
  };
  content: HierarchyContent;
  sources: ReactNode;
  children?: ReactNode;
  relatedMap?: { href: string; title: string };
};

export function InstitutionHierarchyMap({
  header,
  content,
  sources,
  children,
  relatedMap,
}: Props) {
  return (
    <main id="main" className="institution-page prosecution-page">
      <header className="institution-intro">
        <a className="text-link" href={header.backHref}>
          ← {header.backLabel}
        </a>
        <h1>{header.title}</h1>
        <p className="heading-description">{header.description}</p>
      </header>
      <HierarchyExplorer {...content} />
      {children}
      <details className="mt-6">
        <summary>Извори и обухват мапе</summary>
        {sources}
      </details>
      {relatedMap && (
        <p className="mt-6">
          <a className="text-link" href={relatedMap.href}>
            {relatedMap.title} →
          </a>
        </p>
      )}
    </main>
  );
}
