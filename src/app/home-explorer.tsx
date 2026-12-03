"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { ProjectSupport } from "@/components/project-support";
import { RegistryExplorer } from "@/components/registry-explorer";
import { buttonVariants } from "@/components/ui/button";
import type { Registry } from "@/lib/registry-types";
import {
  AssemblyChamberButton,
  MemberMap,
  type Groups,
  type Member,
  type OpenChamber,
} from "./institucije/skupstina/member-map";

export function HomeExplorer({
  registry,
  members,
  groups,
  term,
}: {
  registry: Registry;
  members: Member[];
  groups: Groups;
  term: number;
}) {
  const [selectedId, setSelectedId] = useState("");
  const openChamber = useRef<OpenChamber>(null);

  return (
    <>
      <RegistryExplorer
        registry={registry}
        headerAction={
          <div className="my-4 flex flex-wrap gap-2">
            <AssemblyChamberButton
              variant="outline"
              onOpen={(trigger, animateEntry) =>
                openChamber.current?.(trigger, animateEntry)
              }
            />
            <ProjectSupport labeled />
          </div>
        }
      />
      <section
        className="workspace assembly-preview"
        aria-labelledby="skupstina-naslov"
      >
        <header className="explorer-header">
          <div>
            <h2 id="skupstina-naslov">Народна скупштина</h2>
            <p className="heading-description">
              Изаберите седиште на мапи да сазнате ко ту седи и којој
              посланичкој групи припада.
            </p>
          </div>
          <Link href="/institucije/skupstina" className={buttonVariants()}>
            Погледај детаље <ArrowRight aria-hidden="true" />
          </Link>
        </header>
        <MemberMap
          members={members}
          groups={groups}
          term={term}
          visible={members}
          selectedId={selectedId}
          onSelect={setSelectedId}
          headingLevel="h3"
          openChamberRef={openChamber}
        />
      </section>
    </>
  );
}
