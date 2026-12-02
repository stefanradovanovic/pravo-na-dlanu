import assembly from "../../content/assembly-directory.json";
import { getRegistry } from "@/lib/registry";
import { siteMetadata } from "@/lib/social-metadata";
import { HomeExplorer } from "./home-explorer";

export const metadata = siteMetadata("/");

export default function Home() {
  const registry = getRegistry();
  return (
    <main id="main">
      <HomeExplorer
        registry={{
          ...registry,
          records: registry.records.map((record) => ({
            ...record,
            facsimile: undefined,
          })),
        }}
        members={assembly.members.map((member) => ({
          id: member.id,
          name: member.name,
          group: member.group,
          photoUrl: member.photoUrl,
          occupation: member.academicTitle?.title ?? member.occupation,
          residence: member.residence,
          birthYear: member.birthYear,
        }))}
        groups={assembly.groups}
        term={assembly.term}
      />
    </main>
  );
}
