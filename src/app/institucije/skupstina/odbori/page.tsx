import { SourceLink } from "@/components/source-link";
import { assemblyRulesSource } from "@/lib/assembly-map";
import data from "../../../../../content/assembly-directory.json";
import { AssemblyShell } from "../assembly-shell";
import { buttonVariants } from "@/components/ui/button";

import { siteMetadata } from "@/lib/social-metadata";

export const metadata = {
  ...siteMetadata("/institucije/skupstina/odbori"),
  title: "Одбори",
  description:
    "Преглед одбора Народне скупштине Србије, њихових надлежности и састава, са везама ка одговарајућим члановима Пословника.",
};
const members = new Map(data.members.map((member) => [member.id, member.name]));

function CommitteeMember({ member, role }: { member: string; role: string }) {
  return (
    <li>
      <a
        className="text-link"
        href={`/institucije/skupstina#poslanik-${member}`}
      >
        {members.get(member)}
      </a>
      <span>{role}</span>
    </li>
  );
}

export default function CommitteesPage() {
  return (
    <AssemblyShell
      title={metadata.title}
      description={`Број одбора: ${data.committees.length}`}
      accessedAt={data.committeesAccessedAt}
    >
      <div className="assembly-committees">
        {data.committees.map((committee) => (
          <article key={committee.article}>
            <h2>{committee.name}</h2>
            <p className="heading-description">{committee.summary}</p>
            <ul className="assembly-list" aria-label="Руководство одбора">
              <CommitteeMember
                member={committee.leadership.chair}
                role={
                  committee.article === 67
                    ? "председник по функцији"
                    : "председник"
                }
              />
              <CommitteeMember
                member={committee.leadership.deputy}
                role="заменик председника"
              />
            </ul>
            <details>
              <summary
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Састав одбора ({committee.seats.length})
              </summary>
              <ul className="assembly-list">
                {committee.seats.map((seat) => (
                  <CommitteeMember key={seat.member} {...seat} />
                ))}
              </ul>
            </details>
            <p className="assembly-links">
              <SourceLink className="text-link" href={committee.source}>
                Састав на сајту Скупштине
              </SourceLink>
              <SourceLink className="text-link" href={committee.leadership.source}>
                Извештај са прве седнице
              </SourceLink>
              {committee.article === 67 && (
                <SourceLink className="text-link" href={assemblyRulesSource(47).href}>
                  Председник по функцији · члан 47. Пословника
                </SourceLink>
              )}
              <SourceLink
                className="text-link"
                href={assemblyRulesSource(committee.article).href}
              >
                Пословник, члан {committee.article}.
              </SourceLink>
            </p>
          </article>
        ))}
      </div>
    </AssemblyShell>
  );
}
