import { SourceLink } from "@/components/source-link";
import { BookOpen } from "lucide-react";
import type { InstitutionSource } from "@/lib/institution-map";

export function InstitutionSources({
  sources,
}: {
  sources: readonly InstitutionSource[];
}) {
  return (
    <ul className="source-list institution-sources" aria-label="Извори">
      {sources.map((source) => (
        <li key={source.href}>
          <BookOpen size={15} aria-hidden="true" />
          <SourceLink className="text-link" href={source.href}>
            {source.title}
          </SourceLink>
        </li>
      ))}
    </ul>
  );
}
