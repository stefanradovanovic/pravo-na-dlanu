import { SourceLink } from "@/components/source-link";
import data from "../../../../content/assembly-directory.json";
import { AssemblyShell } from "./assembly-shell";
import { MemberDirectory } from "./member-directory";
import { VotingPauseNotice } from "./member-rating";

import { siteMetadata } from "@/lib/social-metadata";

export const metadata = {
  ...siteMetadata("/institucije/skupstina"),
  title: "Народни посланици",
  description:
    "Именик народних посланика Србије са посланичким групама, мапом седења у Великој сали и везама ка изворима Народне скупштине.",
};

export default function MembersPage() {
  return (
    <AssemblyShell
      title={metadata.title}
      description={`Број посланика: ${data.members.length}`}
      accessedAt={data.accessedAt}
    >
      <VotingPauseNotice />
      <MemberDirectory
        members={data.members.map(({ academicTitle, ...member }) => ({
          ...member,
          occupation: academicTitle?.title ?? member.occupation,
        }))}
        groups={data.groups}
        term={data.term}
      />
      <p className="assembly-links">
        <SourceLink className="text-link" href={data.memberSource}>
          Скупштински именик посланика
        </SourceLink>
        <SourceLink className="text-link" href={data.groupSource}>
          Састав посланичких група
        </SourceLink>
      </p>
    </AssemblyShell>
  );
}
