import { load } from "cheerio";
import { getLawDocument } from "./registry";
import type { GovernmentPlace } from "./place-hierarchy";

export function getLocalGovernmentPlaces(): GovernmentPlace[] {
  const law = getLawDocument("0a6f3853-5e78-4154-8cbb-80b1aee4f240");
  if (!law) throw new Error("Missing territorial organization law");
  function article(number: number) {
    const body = law?.markdown
      .split(`## Члан ${number}.\n`)[1]
      ?.split("\n## Члан ")[0];
    if (!body) throw new Error(`Missing territorial article ${number}`);
    return body;
  }
  function names(number: number) {
    const $ = load(article(number));
    return $("tr")
      .toArray()
      .flatMap((row) => {
        const label = $(row).children("td").first().text().trim();
        const match = /^\d+[а-я]?\.?\s+(\p{Lu}.*)$/u.exec(label);
        return match ? [match[1].split(" Седиште ")[0].trim()] : [];
      });
  }
  const vojvodina = new Set(
    article(27)
      .trim()
      .split(": ")
      .slice(1)
      .join(", ")
      .replace(" и градови", "")
      .replace(/\.$/, "")
      .split(/, | и /u),
  );
  const cities = new Set([...names(20), "Београд"]);
  const all = new Set([...cities, ...names(16)]);
  for (const name of vojvodina) {
    if (!all.has(name)) throw new Error(`Unmatched Vojvodina place: ${name}`);
  }
  const priority = ["Нови Сад", "Бачка Паланка", "Ниш"];
  return [
    ...priority,
    ...[...all]
      .filter((name) => !priority.includes(name))
      .sort((a, b) => a.localeCompare(b, "sr")),
  ].map((name) => ({
    name,
    city: cities.has(name),
    vojvodina: vojvodina.has(name),
  }));
}
