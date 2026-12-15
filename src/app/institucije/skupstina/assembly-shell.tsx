import type { ReactNode } from "react";
import { PageHeading } from "@/components/page-heading";
import { assemblyPath, mainSiteHref } from "@/lib/assembly-site";
import { SourceAccessDate } from "../ministry-profile";
import "../institutions.css";
import "./assembly.css";

const routes = [
  { name: "Народни посланици", href: assemblyPath },
  { name: "Одбори", href: mainSiteHref("/institucije/skupstina/odbori") },
];

export function AssemblyShell({
  title,
  description,
  accessedAt,
  backHref = mainSiteHref("/institucije#institucija-narodna-skupstina"),
  children,
}: {
  title: string;
  description: string;
  accessedAt: string;
  backHref?: string;
  children: ReactNode;
}) {
  return (
    <main id="main" className="institution-page assembly-page">
      <PageHeading
        back={{ href: backHref, label: "Народна скупштина" }}
        title={title}
        description={`${description} · XV сазив`}
      />
      <nav className="assembly-nav" aria-label="Састав Народне скупштине">
        {routes.map((route) => (
          <a
            className="text-link"
            key={route.href}
            href={route.href}
            aria-current={route.name === title ? "page" : undefined}
          >
            {route.name}
          </a>
        ))}
      </nav>
      {children}
      <footer>
        <SourceAccessDate accessedAt={accessedAt} />
      </footer>
    </main>
  );
}
