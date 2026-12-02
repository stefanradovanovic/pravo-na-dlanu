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
        members={assembly.members.map(
          ({ id, name, group, photoUrl, occupation, residence }) => ({
            id,
            name,
            group,
            photoUrl,
            occupation,
            residence,
          }),
        )}
        groups={assembly.groups}
        term={assembly.term}
      />
    </main>
  );
}
