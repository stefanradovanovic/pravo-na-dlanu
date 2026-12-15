import type { ReactNode } from "react";
import { PageHeading } from "@/components/page-heading";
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
    <main id="main" className="institution-page">
      <PageHeading
        back={{ href: header.backHref, label: header.backLabel }}
        title={header.title}
        description={header.description}
      />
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
