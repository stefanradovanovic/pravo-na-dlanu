import { z } from "zod";
import { normalizePersonName } from "../src/lib/search";
import settings from "./news-topics.json";

// Shared by the dashboard and both passes of the hourly collector.
export const standardTopics: Record<string, RegExp> = {
  "Избори, РИК и референдуми":
    /\b(izbor|birac|glasanj|rik\b|referendum|kandidat|posmatrack|crta\b|mandat)/,
  "Скупштина и посланици": /\b(skupstin|poslanik|poslanic|parlament)/,
  "Влада и министри": /\b(ministar|vlad[aei]\b|premijer|macut)/,
  "Председник и Вучић": /\b(predsednik|vucic)/,
  Чупић: /\bcupic/,
  "Странке, СНС и опозиција": /\b(strank|sns\b|opozic)/,
  "Судови и тужилаштва":
    /\b(tuzilas|sud\b|sudij|vjt\b|ojt\b|pritvor|presud|optuz)/,
  "Протести и блокаде": /\b(protest|blokad)/,
  "Студентске иницијативе": /\bstudentsk/,
  Корупција: /\bkorupc/,
  "Устав, закони и уредбе": /\b(ustavn|zakon|uredba)/,
  "Буџет и јавна средства": /\b(budzet|javn[ie] sredstv)/,
  "Јавне набавке и предузећа": /\b(javnih nabav|javn[ao] preduzec|javne nabav)/,
  "Општине, градоначелници и одборници": /\b(opstin|gradonacel|odbornik)/,
  Повереник: /\bpoverenik/,
  Санкције: /\bsankcij/,
  "МУП и ванредне ситуације": /\b(mup\b|vanredn)/,
};
export const reviewTopics: Record<string, RegExp> = {
  "Оставке, смене и одговорност":
    /\b(ostavk|smen[aeiu]|krivicn\w* prijav|odgovornos|funkcion|inspekc)/,
  "Заштитник и повереници": /\b(zastitnik|poveren)/,
  "Градови, урбанизам и водовод":
    /\b(gradsk|urbanis|gradonac|vodovod|lokaln\w* samouprav)/,
  Синдикати: /\bsindikat/,
  "Сирене, узбуне и надстрешница": /\b(siren[aeu]|uzbunj|nadstresnic|uzbun)/,
  "Европске интеграције": /\bevropsk\w* integracij/,
  "Новинари и НУНС": /\b(nuns|novinar)/,
  "Активизам и Крени-промени": /\b(kreni promeni|aktivist|javnom interes)/,
  "Студенти и универзитети": /\b(student|univerzitet|dekana?\b|rektor)/,
  "Држава, власт и институције": /\b(ministr|drzavn|institucij|vlast|politic)/,
};
export const builtins = { ...standardTopics, ...reviewTopics };
export const relevant = (text: string) =>
  Object.values(standardTopics).some((pattern) => pattern.test(text));
export const civic = (text: string) =>
  Object.values(reviewTopics).some((pattern) => pattern.test(text));

const phrase = z
  .string()
  .trim()
  .max(120)
  .refine((s) => !!normalizePersonName(s));
export const topicSettings = z
  .record(
    phrase,
    z.object({
      mode: z.enum(["include", "exclude", "default"]),
    }),
  )
  .refine((rules) => {
    const keys = Object.keys(rules);
    return (
      keys.length <= 100 &&
      new Set(keys.map(normalizePersonName)).size === keys.length
    );
  });

// Full names are editorial equivalents, independent of grammatical endings.
const institutions = new Map([
  ["rem", "Регулаторно тело за електронске медије"],
  ["rik", "Републичка изборна комисија"],
  ["rts", "Радио телевизија Србије"],
  ["mup", "Министарство унутрашњих послова"],
  ["nbs", "Народна банка Србије"],
  ["eps", "Електропривреда Србије"],
]);

function wordPattern(word: string, acronym: boolean) {
  // Only normalized ASCII letters and digits enter the expression. Keep
  // complete token boundaries so REM never matches remont or vreme.
  if (
    /^(za|na|od|iz|u|i|o|sa|do|po|pri|bez|ili|protiv)$/.test(word) ||
    /[0-9]/.test(word)
  )
    return word;
  if (acronym || institutions.has(word))
    return word + "(?:a|u|om|em|ov|ova|ovu|ovog|ovom)?";
  if (word.length < 3) return word;
  if (word === "aleksandar")
    return "aleksand(?:ar|r(?:a|u|om|ov|ova|ovog|ovom))";
  if (word === "studenti") return "student(?:i|e|a|ima)";
  if (word.endsWith("ac") && word.length > 4)
    return word.slice(0, -2) + "(?:ac|c[auie]|cem|cima)";
  if (word.endsWith("i") && word.length > 4)
    return (
      word.slice(0, -1) +
      "(?:a|e|i|o|u|om|em|ama|ima|og|oga|oj|ih|im|ome|omu|eg|emu)?"
    );
  if (/[aeiou]$/.test(word) && word.length > 3)
    return (
      word.slice(0, -1) +
      "(?:a|e|i|o|u|om|em|ama|ima|og|oga|oj|ih|im|ome|omu|eg|emu|jem)"
    );
  return (
    word +
    "(?:a|u|om|em|i|e|ima|ovi|ova|ove|ovima|ev|eva|evog|evom|ov|ovog|ovom)?"
  );
}

export function topicPattern(name: string) {
  const normalized = normalizePersonName(name);
  const alternatives = [name];
  for (const [short, full] of institutions) {
    if (normalized === short) alternatives.push(full);
    if (normalized === normalizePersonName(full)) alternatives.push(short);
  }
  const patterns = alternatives.map((term) => {
    const words = normalizePersonName(term).split(" ");
    const acronym =
      words.length === 1 && term === term.toUpperCase() && term.length <= 6;
    return words.map((word) => wordPattern(word, acronym)).join(" ");
  });
  return new RegExp("\\b(?:" + patterns.join("|") + ")\\b");
}

export function compileTopics(input: unknown) {
  const rules = Object.entries(topicSettings.parse(input)).map(
    ([name, rule]) => ({
      name,
      mode: rule.mode,
      pattern: Object.hasOwn(builtins, name)
        ? builtins[name]
        : topicPattern(name),
    }),
  );
  return (normalized: string) => {
    const matches = rules.filter(
      (r) => r.mode !== "default" && r.pattern.test(normalized),
    );
    return matches.find((r) => r.mode === "exclude") ?? matches[0];
  };
}

export const matchTopic = compileTopics(settings);
