import type { Viewport } from "next";
import { assemblyModelHref } from "@/lib/assembly-site";
import data from "../../../../content/assembly-directory.json";
import { AssemblyModel } from "./assembly-model";

export const viewport: Viewport = {
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export const metadata = {
  title: "Народна скупштина у 3Д",
  description:
    "Истражите Велику салу, Централни хол и Кабинет председника Народне скупштине у 3Д.",
  alternates: { canonical: assemblyModelHref },
};

export default function AssemblyModelPage() {
  return (
    <AssemblyModel
      members={data.members.map(({ academicTitle, ...member }) => ({
        ...member,
        occupation: academicTitle?.title ?? member.occupation,
      }))}
      groups={data.groups}
      term={data.term}
    />
  );
}
