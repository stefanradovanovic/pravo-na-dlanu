"use client";

import { SourceLink } from "@/components/source-link";
import Image from "next/image";
import { useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { PageIndex, PageIndexDrawer } from "@/components/page-index";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from "@/components/ui/accordion";
import { normalizeSearch } from "@/lib/search";
import register from "../../../content/parties/register.json";
import publishedLeadership from "../../../content/parties/leadership.json";
import publishedPresidents from "../../../content/parties/presidents.json";

type Presidency = {
  role: string;
  source: string;
  people: {
    name: string;
    src: string;
    credit: string;
    source: string;
    license?: string;
    licenseUrl?: string;
  }[];
};

const presidents: Record<string, Presidency | undefined> = publishedPresidents;

type Leadership = {
  description?: string;
  scope: string;
  source: string;
  members: string[][];
};

const leadership: Record<string, Leadership | undefined> = publishedLeadership;
const parties = register.parties
  .map((party) => ({
    ...party,
    id: "stranka-" + normalizeSearch(party.name).replaceAll(" ", "-"),
    officials: leadership[party.short],
    presidency: presidents[party.name],
    search: normalizeSearch(
      [
        party.name,
        party.short,
        party.representative,
        ...(presidents[party.name]?.people.map((person) => person.name) ?? []),
      ].join(" "),
    ),
  }))
  .sort(
    (a, b) =>
      Number(Boolean(b.officials)) - Number(Boolean(a.officials)) ||
      Number(Boolean(b.presidency)) - Number(Boolean(a.presidency)) ||
      a.name.localeCompare(b.name, "sr", { ignorePunctuation: true }),
  );

const pageSize = 12;

export function PartyDirectory({ children }: { children: ReactNode }) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(parties.length);
  const matches = useMemo(() => {
    const terms = normalizeSearch(query).split(" ");
    return parties.filter((party) =>
      terms.every((term) => party.search.includes(term)),
    );
  }, [query]);
  // Export every anchor, then paginate around the incoming fragment after hydration.
  useLayoutEffect(() => {
    let frame = 0;
    function followFragment(initial: boolean) {
      const id = window.location.hash.slice(1);
      if (!initial && document.getElementById(id)) return;
      const position = parties.findIndex((party) => party.id === id);
      if (!initial && position < 0) return;
      setQuery("");
      setLimit(Math.max(pageSize, position + 1));
      cancelAnimationFrame(frame);
      if (position >= 0)
        frame = requestAnimationFrame(() =>
          document.getElementById(id)?.scrollIntoView(),
        );
    }
    followFragment(true);
    const onHashChange = () => followFragment(false);
    window.addEventListener("hashchange", onHashChange);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", onHashChange);
    };
  }, []);
  const items = useMemo(
    () => matches.map(({ id, name }) => ({ id, label: name })),
    [matches],
  );
  const index = {
    title: "Списак странака",
    label: "Списак активних странака",
    contentId: "aktivne-stranke",
    barId: "spisak-stranaka",
    items,
    onJump(id: string) {
      const needed = matches.findIndex((party) => party.id === id) + 1;
      if (needed > limit) flushSync(() => setLimit(needed));
    },
  };

  return (
    <div className="parties">
      {items.length > 0 && (
        <div id={index.barId} className="page-index-trigger party-index-bar">
          <PageIndexDrawer {...index} />
        </div>
      )}
      <div className="party-columns">
        {items.length > 0 && <PageIndex {...index} />}
        <section className="party-directory" aria-label="Активне странке">
          <Input
            type="search"
            aria-label="Претрага странака"
            placeholder="Назив странке, скраћеница или име представника"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setLimit(pageSize);
            }}
          />
          <p className="search-status party-coverage" role="status">
            {query
              ? `Пронађено: ${matches.length} од ${parties.length}`
              : `Уписано у регистар: ${parties.length}`}{" "}
            · <SourceLink href={register.source}>Регистар политичких странака</SourceLink> ·{" "}
            <time dateTime={register.accessed}>29. 11. 2026.</time>
          </p>
          <p className="party-coverage">
            Портрети председника доступни су за{" "}
            {Object.keys(publishedPresidents).length} странака. Код осталих је
            наведено име заступника из регистра. У одељку „Чланови” приказани су
            јавно објављени спискови руководства.
          </p>
          <div id={index.contentId}>
            {matches.slice(0, limit).map((party) => {
              const { officials, presidency } = party;
              return (
                <article
                  className="party-entry"
                  key={party.id}
                  id={party.id}
                  data-index-entry=""
                  tabIndex={-1}
                >
                  <h2>
                    {party.name}
                    {party.short && party.short !== party.name && (
                      <small> ({party.short})</small>
                    )}
                  </h2>
                  <p className="heading-description">
                    {officials?.description ??
                      `${party.type ? party.type + ". " : ""}Датум оснивања према регистру: ${party.founded}.`}
                  </p>
                  {presidency ? (
                    <div className="party-presidents">
                      {presidency.people.map((person) => (
                        <figure key={person.name} className="party-president">
                          <Image
                            unoptimized
                            src={person.src}
                            width={100}
                            height={120}
                            alt={person.name}
                          />
                          <figcaption>
                            <span className="party-president-role">
                              {presidency.role}
                            </span>
                            <SourceLink
                              className="party-president-name"
                              href={presidency.source}
                            >
                              {person.name}
                            </SourceLink>
                            <small>
                              <SourceLink href={person.source}>{person.credit}</SourceLink>
                              {person.license && (
                                <>
                                  {" "}
                                  ·{" "}
                                  {person.licenseUrl ? (
                                    <SourceLink href={person.licenseUrl}>
                                      {person.license}
                                    </SourceLink>
                                  ) : (
                                    person.license
                                  )}
                                </>
                              )}
                            </small>
                          </figcaption>
                        </figure>
                      ))}
                    </div>
                  ) : (
                    <p>
                      <strong>Заступник у регистру</strong> ·{" "}
                      {party.representative}
                    </p>
                  )}
                  <Accordion>
                    <AccordionItem value="members">
                      <AccordionTrigger aria-label={`Чланови — ${party.name}`}>
                        Чланови
                      </AccordionTrigger>
                      <AccordionContent>
                        {officials ? (
                          <>
                            <p className="party-roster-heading">
                              {officials.scope} · {officials.members.length}
                            </p>
                            <ul className="party-members">
                              {officials.members.map(([name, role]) => (
                                <li key={name}>
                                  <span>{name}</span>
                                  {role && <small>{role}</small>}
                                </li>
                              ))}
                            </ul>
                            <SourceLink href={officials.source}>
                              Списак на сајту странке
                            </SourceLink>
                          </>
                        ) : (
                          <p>
                            У овом прегледу још нема провереног списка
                            руководства.{" "}
                            <SourceLink href={register.source}>
                              Подаци о заступнику у регистру
                            </SourceLink>
                          </p>
                        )}
                      </AccordionContent>
                    </AccordionItem>
                  </Accordion>
                </article>
              );
            })}
          </div>
          {matches.length === 0 && (
            <p>
              Нема резултата. Покушај са краћим називом или скраћеницом странке.
            </p>
          )}
          {matches.length > limit && (
            <Button
              variant="outline"
              onClick={() => setLimit(limit + pageSize)}
            >
              Прикажи још странака ({matches.length - limit})
            </Button>
          )}
        </section>
        {children}
      </div>
    </div>
  );
}
