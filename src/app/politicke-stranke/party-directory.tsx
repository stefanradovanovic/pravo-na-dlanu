"use client";

import Image from "next/image";
import { useState } from "react";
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

export function PartyDirectory() {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(pageSize);
  const terms = normalizeSearch(query).split(" ");
  const matches = parties.filter((party) =>
    terms.every((term) => party.search.includes(term)),
  );
  return (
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
      <p className="party-coverage" role="status">
        {query
          ? `Пронађено: ${matches.length} од ${parties.length}`
          : `Уписано у регистар: ${parties.length}`}{" "}
        · <a href={register.source}>Регистар политичких странака</a> ·{" "}
        <time dateTime={register.accessed}>29. 11. 2026.</time>
      </p>
      <p className="party-coverage">
        Портрети председника доступни су за{" "}
        {Object.keys(publishedPresidents).length} странака. Код осталих је
        наведено име заступника из регистра. У одељку „Чланови” приказани су
        јавно објављени спискови руководства.
      </p>
      {matches.slice(0, limit).map((party) => {
        const { officials, presidency } = party;
        return (
          <article className="party-entry" key={party.name}>
            <h2>
              {party.name}
              {party.short && party.short !== party.name && (
                <small> ({party.short})</small>
              )}
            </h2>
            <p>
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
                      <a
                        className="party-president-name"
                        href={presidency.source}
                      >
                        {person.name}
                      </a>
                      <small>
                        <a href={person.source}>{person.credit}</a>
                        {person.license && (
                          <>
                            {" "}
                            ·{" "}
                            {person.licenseUrl ? (
                              <a href={person.licenseUrl}>{person.license}</a>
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
                <strong>Заступник у регистру</strong> · {party.representative}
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
                      <a href={officials.source}>Списак на сајту странке</a>
                    </>
                  ) : (
                    <p>
                      У овом прегледу још нема провереног списка руководства.{" "}
                      <a href={register.source}>
                        Подаци о заступнику у регистру
                      </a>
                    </p>
                  )}
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </article>
        );
      })}
      {matches.length === 0 && (
        <p>
          Нема резултата. Покушај са краћим називом или скраћеницом странке.
        </p>
      )}
      {matches.length > limit && (
        <Button variant="outline" onClick={() => setLimit(limit + pageSize)}>
          Прикажи још странака ({matches.length - limit})
        </Button>
      )}
    </section>
  );
}
