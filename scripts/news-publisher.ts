import { additionalPublishers } from "./news-sources";
import { matchTopic, relevant, civic } from "./news-topics";
import { load } from "cheerio";
import { localClock } from "../src/lib/news";
import { normalizePersonName } from "../src/lib/search";
import {
  timelineSchema,
  type Timeline,
  type Report,
} from "../src/lib/timeline-model";

export type Source = {
  name: string;
  url: string;
  format?: "assembly" | "official" | "odihr" | "birn" | "students" | "rtv";
  paths?: RegExp;
  dateOnly?: boolean;
};
export type Candidate = {
  title: string;
  date: string;
  time?: string;
  url: string;
  name: string;
  excerpt?: string;
  description?: string;
  summaryText?: string;
  reviewOnly?: boolean;
  social?: { label: string; url: string }[];
};

const letters: Record<string, string> = Object.fromEntries(
  Array.from("abcčćdđefghijklmnoprsštuvzž").map((c, i) => [
    c,
    "абцчћдђефгхијклмнопрсштувзж"[i],
  ]),
);
Object.assign(letters, { lj: "љ", nj: "њ", dž: "џ" });
export function cyrillic(text: string) {
  return text.normalize("NFC").replace(/dž|lj|nj|[a-zčćđšž]/gi, (match) => {
    const char = letters[match.toLowerCase()] ?? match;
    return match[0] === match[0].toLowerCase() ? char : char.toUpperCase();
  });
}

export function articleURL(value: string, source: Source) {
  try {
    const home = new URL(source.url);
    const url = new URL(value, home);
    const domain = (u: URL) => u.hostname.replace(/^www\./, "");
    if (
      !/^https?:$/.test(url.protocol) ||
      url.username ||
      url.password ||
      url.port ||
      domain(url) !== domain(home) ||
      url.pathname === "/" ||
      url.pathname === new URL(source.url).pathname ||
      (source.paths && !source.paths.test(url.pathname))
    )
      return;
    url.protocol = "https:";
    url.hash = "";
    for (const key of [...url.searchParams.keys()])
      if (/^(utm_|fbclid|gclid)/i.test(key)) url.searchParams.delete(key);
    return url.href;
  } catch {
    return;
  }
}

const months =
  "јануар фебруар март април мај јун јул август септембар октобар новембар децембар".split(
    " ",
  );
function officialDate(label: string) {
  const match = cyrillic(label)
    .toLowerCase()
    .match(/(\d{1,2})\.\s+([а-яљњћђџј]+)\s+(\d{4})/);
  if (!match) return;
  const m = months.indexOf(match[2]) + 1;
  if (!m) return;
  return [match[3], String(m).padStart(2, "0"), match[1].padStart(2, "0")].join(
    "-",
  );
}

export function newsWindow(now: Date) {
  const { date, time } = localClock(now);
  // Recheck until noon in case an early scheduled job is delayed or skipped.
  const morning = time >= "07:55" && time < "12:00";
  const yesterday = new Date(Date.parse(date) - 86400000)
    .toISOString()
    .slice(0, 10);
  const acceptsDate = (day?: string) =>
    day === date || ((morning || time < "01:00") && day === yesterday);
  function accepts(stamp: Date) {
    if (!Number.isFinite(+stamp) || stamp > now) return false;
    if (+now - +stamp <= 6 * 3600000) return true;
    if (!morning) return false;
    const local = localClock(stamp);
    return (
      local.date === date || (local.date === yesterday && local.time >= "22:00")
    );
  }
  function acceptsLocal(date: string, time: string) {
    // Match the Serbian wall clock against CET and CEST, skipping nonexistent times.
    return ["+01:00", "+02:00"].some((offset) => {
      const published = new Date(date + "T" + time + ":00" + offset);
      if (!accepts(published)) return false;
      const local = localClock(published);
      return local.date === date && local.time === time;
    });
  }
  return { acceptsDate, accepts, acceptsLocal };
}

function context(description: string, article = false) {
  if (!description || description.length > (article ? 64000 : 10000)) return;
  const $ = load(description);
  $("script,style,aside").remove();
  if (article) {
    $("figure,blockquote,nav,footer,form,iframe").remove();
    $("p,br,div,li,h2,h3").after(" ");
  }
  const text = cyrillic($("body").text().replace(/\s+/g, " ").trim());
  return text
    .replace(/[\u202a-\u202e\u2066-\u2069]/g, "")
    .slice(0, article ? 3400 : 1800);
}

function lead(text: string) {
  const sentence = new Intl.Segmenter("sr", { granularity: "sentence" })
    .segment(text)
    .containing(0)
    ?.segment.trim();
  if (
    !sentence ||
    sentence.length < 50 ||
    sentence.length > 200 ||
    sentence.split(" ").length > 25 ||
    !/^[А-ЯЉЊЂЋЏЈ][^<>a-zA-Z]*\.$/u.test(sentence) ||
    /https|www|…|\.\.|[\u202a-\u202e\u2066-\u2069]/i.test(sentence)
  )
    return;
  return sentence;
}

export function parseNews(source: Source, body: string, now: Date) {
  const $ = load(body, { xml: !source.format });
  const selectors = {
    official: ".press-title a",
    assembly: ".news_ticker a:has(.ticker_date)",
    odihr: "a.card:has(.card__title)",
    birn: "article h2 a",
    rtv: ".card-block .card-title a[href]",
    students: "main a:has(time):has(h2)",
  };
  const nodes = $(source.format ? selectors[source.format] : "channel > item");
  if (!nodes.length) throw Error("No news entries");
  const result: Candidate[] = [];
  const window = newsWindow(now);
  nodes.each((_, node) => {
    const item = $(node);
    const link = source.format
      ? item.attr("href")
      : item.children("link").first().text();
    const url = link && articleURL(link.trim(), source);
    if (!url) return;
    if (
      additionalPublishers.has(source.name) &&
      item
        .children("category")
        .toArray()
        .some((el) =>
          /^(sport|kultura|stav|kolumne|zabava|promo|pozivnica|podkast|svet)$/.test(
            normalizePersonName($(el).text()),
          ),
        )
    )
      return;
    let date, time, title;
    if (source.format === "rtv") {
      const stamp = item
        .closest(".card-block")
        .find("small.text-muted")
        .first()
        .text();
      date = officialDate(stamp);
      // The time after the arrow is an edit, not the original publication.
      time = stamp.match(/\|\s*([01]\d:[0-5]\d|2[0-3]:[0-5]\d)\b/)?.[1];
      if (!date || !time || !window.acceptsLocal(date, time)) return;
      title = item.text();
    } else if (source.format === "odihr") {
      date = item.find("time").attr("datetime")?.slice(0, 10);
      if (!date || !window.acceptsDate(date)) return;
      title = item.find(".card__title").text();
    } else if (source.format === "birn") {
      date = item
        .closest("article")
        .find(".date")
        .text()
        .trim()
        .split("/")
        .reverse()
        .join("-");
      if (!window.acceptsDate(date)) return;
      title = item.text();
    } else if (source.format === "students") {
      const stamp = item.find("time").attr("datetime") ?? "";
      const published = new Date(stamp);
      if (!stamp.endsWith("Z") || !window.accepts(published)) return;
      ({ date, time } = localClock(published));
      title = item.find("h2").first().text();
    } else if (source.format) {
      const label =
        source.format === "assembly"
          ? item.find(".ticker_date")
          : item.closest(".content-items").find(".item-date");
      date = officialDate(label.text());
      if (!date || !window.acceptsDate(date)) return;
      title = item.clone().children(".ticker_date").remove().end().text();
    } else {
      const raw = item.children("pubDate").first().text().trim();
      if (!/(?:GMT|UTC|Z|[+-]\d{2}:?\d{2})$/i.test(raw)) return;
      const published = new Date(raw);
      // Pištaljka supplies a calendar date at midnight GMT, even for late posts.
      if (source.dateOnly && raw.endsWith("00:00:00 GMT")) {
        if (!Number.isFinite(+published) || published > now) return;
        date = published.toISOString().slice(0, 10);
        if (!window.acceptsDate(date)) return;
      } else {
        if (!window.accepts(published)) return;
        ({ date, time } = localClock(published));
      }
      title = item.children("title").first().text();
    }
    const leadText =
      !source.format && context(item.children("description").first().text());
    const article =
      !source.format &&
      context(item.children("content\\:encoded").first().text(), true);
    const summaryText =
      article && article.length > (leadText || "").length ? article : leadText;
    const description = leadText && leadText.slice(0, 280);
    const excerpt = description && lead(description);
    result.push({
      ...(excerpt ? { excerpt } : {}),
      ...(description ? { description } : {}),
      ...(summaryText ? { summaryText } : {}),
      name: source.name,
      url,
      date,
      time,
      title: title.replace(/\s+/g, " ").trim(),
    });
  });
  return result;
}

export function studentStatement(
  entry: Candidate,
  html: string,
): Candidate | undefined {
  const $ = load(html);
  const post = $("main article:has(h1)").first();
  if (post.find("h1").first().text().trim() !== entry.title) return;
  post.find("blockquote,aside,nav,script,style").remove();
  const signed = post
    .find('[rel="author"],.byline,.signature')
    .toArray()
    .concat(post.find("p").last().toArray())
    .some((el) =>
      /^Студентска листа(?:\s*[—–-]\s*Студенти побеђују)?[.!]?$/i.test(
        cyrillic($(el).text().trim()),
      ),
    );
  if (!signed) return;
  const social: NonNullable<Candidate["social"]> = [];
  post.find("a[href]").each((_, el) => {
    const href = $(el).attr("href")!;
    if (
      /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/studentblokade\/status\/\d+\/?$/i.test(
        href,
      )
    )
      social.push({ label: "Икс — Студентска листа", url: href });
    if (
      /^https:\/\/(?:www\.)?instagram\.com\/studenti_u_blokadi\/(?:p|reel)\/[\w-]+\/?$/i.test(
        href,
      )
    )
      social.push({ label: "Инстаграм — Студентска листа", url: href });
  });
  return { ...entry, title: "Студентска листа — " + entry.title, social };
}

export function investigativeSource(name: string) {
  return ["КРИК", "БИРН", "ЦИНС", "Пиштаљка", "ВОЈС", "Радар"].includes(name);
}

export function publicSpending(item: Candidate) {
  const text = normalizePersonName(
    [item.title, item.description, item.summaryText?.slice(0, 480)].join(" "),
  );
  return (
    /\b(telekom\b|eps\b|elektroprivred|drzavn\w* (preduzec|kompanij|firm)|javn\w* (preduzec|nov|sredstv|nabav)|budzet|novac gradjana|novcem gradjana)/.test(
      text,
    ) &&
    /\b(ugovor|sponzor|isplat|uplati|platil|potros|trosi|nabav|tender|subvenc|finansir|zloupotreb|milion|korupc)/.test(
      text,
    )
  );
}

const exclude =
  /\b(uzivo\b|live\b|blog\b|anketa\b|horoskop|fudbal|kosark|sportsk|tenis|utakmic|rukomet|odbojk|vaterpol|liga sampiona|superlig|evrolig|premijer lig|transfer igrac|rezultat meca|nba\b|derbi\b|golkiper|strelac gola|grand slem|grend slem|promocij|oglas\b|rijaliti|estrad|kladionic|celebrit|trac rubrik|crveni tepih|zvezde granda|tv program|nagradna igra|promo kod|kolumna|recept\b|u svetu)/;
export function words(s: string) {
  return new Set(
    normalizePersonName(s)
      .split(" ")
      .filter(
        (t) =>
          t.length >= 3 &&
          !/^(zbog|protiv|ovo|koji|koje|danas|novi|nova|nakon|srbij[aeiu])$/.test(
            t,
          ),
      )
      .map((t) => t.slice(0, 5)),
  );
}
// Compare the core of a timed broadcast ban before the fuzzy overlap test.
// A trailing reason and an optional regulator attribution vary by outlet.
function broadcastBan(text: string) {
  if (
    !/\bzabran(io|ila|jeno|e|a)\b/.test(text) ||
    !/\bemit(ovanje|ovanja|uje)\b/.test(text) ||
    !/\b(dan|dana|sata|sati|meseca|meseci)\b/.test(text)
  )
    return;
  const [decision, reason] = text.split(" zbog ", 2);
  const core = decision
    .replace(/\b(savet )?rem( a)?\b/g, " ")
    .replace(/\b(tv|na|da)\b/g, " ")
    .replace(/\bzabran(io|ila|jeno|e|a)\b/g, "zabrana")
    .replace(/\bemit(ovanje|ovanja|uje)\b/g, "emitovanje")
    .replace(/\b(pink|dnevnik)[au]\b/g, "$1")
    .replace(/\bnacionalnog\b/g, "nacionalni")
    .replace(/\btri\b/g, "3")
    .split(/\s+/)
    .filter(Boolean)
    .sort();
  if (core.length >= 6) return { key: core.join(" "), reason };
}

function sameBan(a: string, b: string) {
  const first = broadcastBan(a),
    second = broadcastBan(b);
  if (!first || !second) return undefined;
  return (
    first.key === second.key &&
    (!first.reason || !second.reason || first.reason === second.reason)
  );
}
// Compare the attributed claim before outlet-specific follow-up clauses.
// Keep word order: swapping the subject and object can reverse a claim.
function attributedClaim(headline: string) {
  const match = /^([^:]{2,60}):\s+(.+)$/.exec(headline);
  if (!match) return;
  const speaker = normalizePersonName(match[1]);
  const [lead, ...rest] = match[2].split(/,(?!\d)|;|\s[–—]\s/);
  const clause = normalizePersonName(lead);
  if (!speaker || !clause) return;

  // "Нико ме неће убедити да ... није" asserts the event. Do not
  // strip ordinary negations, or equate the factory and town in other news.
  const event = clause
    .replace(
      /^(?:sta god pokazale istrage )?(?:nikada|niko) me nece ubediti da se u (.+) nije dogodilo (?:nista|nesto) (\w+)$/,
      "nesto $2 se dogodilo u $1",
    )
    .replace(/^u (.+) se dogodilo nesto (\w+)$/, "nesto $2 se dogodilo u $1")
    .replace(
      /^(nesto cudno se dogodilo u )(?:fabrici )?prva iskra$/,
      "$1baricu",
    );
  return { speaker, clause: event, tail: rest.join(" ") };
}

// A shared topic alone does not establish that two stories cover the same action.
export function compatibleActions(
  first: string,
  second: string,
  semantic = false,
) {
  const stages = [
    /\b(predloz|predlog|zatraz|trazi|zahtev)/,
    /\b(usvoji|usvojen|izglasa|odobri|odredi|odreden)/,
    /\b(odbi|odbac|odbije|odbija)/,
    /\b(uhaps|hapsenj|prived)/,
    /\b(pusten|oslobod|ukinu)/,
    /\b(optuzi|optuznic)/,
    /\b(osudi|osuden|presud)/,
    /\b(demant|negira|ospor|nije|nisu|ne\b)/,
    /\b(najav|zakaza|planira)/,
  ];
  const a = normalizePersonName(first),
    b = normalizePersonName(second);
  if (semantic && sameBan(a, b) === false) return false;
  // A paraphrase may omit an announcement verb, never a conflicting legal stage.
  const guards = semantic ? stages.slice(0, -1) : stages;
  if (guards.some((pattern) => pattern.test(a) !== pattern.test(b)))
    return false;
  const datesA = a.match(calendarDate),
    datesB = b.match(calendarDate);
  if (datesA && datesB && datesA.join() !== datesB.join()) return false;
  const numbers = (s: string) =>
    s
      .match(/\b\d+\b/g)
      ?.sort()
      .join(",");
  return !numbers(a) || !numbers(b) || numbers(a) === numbers(b);
}
// Resolve a shortened attribution only when the same edition identifies one person.
export function speakerIndex(headlines: string[]) {
  const aliases = new Map<string, string>();
  for (const title of headlines) {
    const speaker = attributedClaim(title)?.speaker;
    if (!speaker) continue;
    const match =
      /^(?:(predsednik narodne skupstine|predsednica narodne skupstine|predsednik skupstine|predsednica skupstine|premijer|premijerka|predsednik srbije|gradonacelnik \w+) )?([a-z]+ ([a-z]+(?:ic|in|ov|ski|ska)))$/.exec(
        speaker,
      );
    if (!match) continue;
    const [, role, name, last] = match;
    for (const alias of [role, last, speaker].filter(Boolean)) {
      aliases.set(
        alias,
        aliases.has(alias) && aliases.get(alias) !== name ? "" : name,
      );
    }
  }
  return (speaker: string) => aliases.get(speaker) || speaker;
}

const calendarDate =
  /\b\d{1,2} (?:januara|februara|marta|aprila|maja|juna|jula|avgusta|septembra|oktobra|novembra|decembra)\b/g;
function expectation(clause: string) {
  const dates = clause.match(calendarDate);
  if (dates?.length !== 1 || !/\b(ocekujem|nadam se da cu)\b/.test(clause))
    return;
  // Move only the date and the expectation verb. Keep the object and its word order.
  const subject = clause
    .replace(calendarDate, " ")
    .replace(/\bujutru\b/g, "ujutro")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^nadam se da cu (ujutro )?imati /, "")
    .replace(/\bocekujem\b/, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(
      /^ime na (?:svom )?stolu i da cu moci da predlozim ([a-z]+)$/,
      "ime $1 na stolu",
    )
    .replace("na svom stolu", "na stolu");
  if (subject.split(" ").length >= 3) return dates[0] + " " + subject;
}

export function conflictingClaims(
  a: string,
  b: string,
  resolve = (s: string) => s,
) {
  const left = attributedClaim(a),
    right = attributedClaim(b);
  if (!left || !right) return false;
  const l = resolve(left.speaker),
    r = resolve(right.speaker);
  if (
    l !== r &&
    (left.clause === right.clause ||
      (/(ic|in|ov|ski|ska)$/.test(l) && /(ic|in|ov|ski|ska)$/.test(r)))
  )
    return true;
  const x = expectation(left.clause),
    y = expectation(right.clause);
  return !!(x || y) && x !== y;
}

export function articleSlug(
  report: Pick<Report, "headline" | "summary" | "sources">,
) {
  return (
    URL.parse(report.sources[0].url)
      ?.pathname.split("/")
      .filter(Boolean)
      .pop()
      ?.replace(/\.html?$/i, "")
      .replace(/[-_]+/g, " ") ?? ""
  );
}

// A headline can disagree with the original article slug. Only
// use that evidence inside a specific incident, never as a global name alias.
export function assemblyFight(
  report: Pick<Report, "headline" | "summary" | "sources">,
) {
  const title = normalizePersonName(report.headline);
  const match = title.match(
    /^tuca u (?:skupstini|parlamentu) (?:kosova|u pristini) (\w+) (?:udario|osamario) poslanika (\w+)\b/,
  );
  // Some local reports lead with the actor and put the venue in the lead.
  const local =
    match ??
    (/\b(skupstini kosova|parlamentu u pristini)\b/.test(
      normalizePersonName(report.summary ?? ""),
    )
      ? title.match(/^(\w+) (?:udario|osamario) poslanika (\w+)\b/)
      : null);
  if (!local) return;
  const actors = [articleSlug(report), report.summary].map(
    (text) =>
      normalizePersonName(text ?? "").match(
        /\b(\w+) (?:je )?(?:samar|osamario|udario)\b/,
      )?.[1],
  );
  return { actor: local[1], target: local[2], actors };
}

export function sameFight(
  a: ReturnType<typeof assemblyFight>,
  b: ReturnType<typeof assemblyFight>,
) {
  if (!a || !b || a.target !== b.target) return false;
  return (
    a.actor === b.actor ||
    a.actors.includes(b.actor) ||
    b.actors.includes(a.actor)
  );
}

// A shorter quotation may paraphrase the opening and end at the first
// complete point. Require matching language on both sides of the break.
export function sameQuoteExcerpt(
  a: string,
  b: string,
  resolve: (s: string) => string,
) {
  const left = attributedClaim(a),
    right = attributedClaim(b);
  if (!left || !right || resolve(left.speaker) !== resolve(right.speaker))
    return false;
  const [short, long] = [left, right].sort(
    (x, y) => x.tail.length - y.tail.length,
  );
  const tail = normalizePersonName(short.tail);
  if (
    tail.split(" ").length < 4 ||
    !(normalizePersonName(long.tail) + " ").startsWith(tail + " ")
  )
    return false;
  const opening = short.clause.split(" ").slice(0, 2).join(" ");
  if (!long.clause.startsWith(opening + " ")) return false;
  const terms = (text: string) => [...words(text)].filter((t) => t.length >= 5);
  const x = terms(short.clause),
    y = terms(long.clause);
  const smaller = x.length <= y.length ? x : y;
  return (
    smaller.length >= 2 &&
    smaller.every((t) => x.includes(t) && y.includes(t)) &&
    compatibleActions(a, b)
  );
}

export function matchingHeadline(
  a: string,
  b: string,
  resolve = speakerIndex([a, b]),
  exactOnly = false,
) {
  if (normalizePersonName(a) === normalizePersonName(b)) return true;
  const leftClaim = attributedClaim(a);
  const rightClaim = attributedClaim(b);
  if (leftClaim && rightClaim) {
    if (resolve(leftClaim.speaker) !== resolve(rightClaim.speaker))
      return false;
    const x = expectation(leftClaim.clause),
      y = expectation(rightClaim.clause);
    if (x || y)
      return x === y && compatibleActions(leftClaim.tail, rightClaim.tail);

    if (
      leftClaim.clause === rightClaim.clause &&
      (!leftClaim.tail || !rightClaim.tail) &&
      words(leftClaim.clause).size >= 4
    )
      return compatibleActions(leftClaim.tail, rightClaim.tail);
  }
  if (!compatibleActions(a, b)) return false;
  const decision = sameBan(normalizePersonName(a), normalizePersonName(b));
  if (decision !== undefined) return decision;
  if (exactOnly) return false;
  const terms = (s: string) =>
    words(normalizePersonName(s).replace(/\bsledec/g, "naredn"));
  const left = terms(a),
    right = terms(b);
  const common = [...left].filter((t) => right.has(t)).length;
  return common >= 4 && common >= Math.max(left.size, right.size) * 0.75;
}

const domestic =
  /\b(srbij|srpsk|beograd|nov[io]m? sad|novog sada|nis[au]?\b|kragujev|vojvodin|baric|vucic|macut|cupic|dacic|rik\b|vjt\b|ojt\b|jtok|sns\b|studentsk[ae] list|vojvodin|skupstin[ae] grada|subotic|zrenjanin|kosov|krusev|valjev|kraljev|cack|cacak|novi pazar|uzic|sabac|sapk|kikind|smederev)/;

function articleKey(value: string) {
  const url = new URL(value);
  const host = url.hostname.replace(/^www\./, "");
  const id =
    host === "021.rs"
      ? url.pathname.match(/\/(\d{5,})\//)?.[1]
      : host === "rts.rs"
        ? url.pathname.match(/\/(\d{6,})\//)?.[1]
        : host === "srbija.gov.rs" || host === "rik.parlament.gov.rs"
          ? url.pathname.match(/\/vest\/(?:sr\/)?(\d+)/)?.[1]
          : undefined;
  return id
    ? host + "/" + id
    : host + url.pathname.replace(/\/$/, "") + url.search;
}

// Require both an incident and evidence of public impact. Names of
// facilities alone also appear in routine business and sports coverage.
const incident =
  /\b(pozar(?:a|i|u|om|e|ima)?\b|zapalil|eksplozij|eksplodir|poplav|zemljotres|klizist|urusav|evakui|evakuacij|(?:curenj[ae]|curi|iscureo|iscurio) (?:gas|amonijak)|kratak spoj|havarij)/;
const publicImpact =
  /\b(fabrik|pogon|industrij|skladist|trafostanic|trafo stanic|elektran|krusik|gasovod|amonijak|rudnik|rafiner|skol|bolnic|vrtic|naselj|evakui|evakuacij|bez struje|bez vod|kontaminira|otrovn|opasn\w* materij|vise povreden|poginul|ugrozen\w* stanovn|vanredn|vise kuc|zatvoren put)/;
const emergencyPlace = /\b(krusik(?:a|u|om)?\b|kovin[au]?\b|prv\w* iskr\w*)/;

const places =
  /\b(nov(?:i|og|om) pazar|obrenov|sapic|nisk|nuns|kreni promeni|novosad|leskov|pancev|zemun|boru\b|loznic|sombor|vrsc|vrsac|pazarsk|kragujev|nislij)/;
const foreign =
  /\b(predsednik sad|predsednik rusije|americki predsednik|evropski parlament|ukrajin|kijev|plenkovic|tiran[aeiu]\b|albansk|tramp|putin|izrael|gazi\b|finske|nemack|francusk|rusij|britanij|hrvatsk|crne gore|slovenij|madjarsk|bosn|americk)/;
// Require a concrete incident and a domestic location before overriding
// an automated rejection. Uncertain locations still need editorial review.
export function emergencyCoverage(entry: Candidate) {
  const title = normalizePersonName(entry.title);
  const evidence =
    title + " " + normalizePersonName(entry.description ?? entry.excerpt ?? "");
  if (
    /\b(vezb[aeiu]\b|simulacij|godisnjic|prevencij|mozda|hipotetick|u slucaju|rizik od)/.test(
      title,
    )
  )
    return;
  const response =
    /\b(otvor\w* (?:telefonsku liniju|punkt|magistral)|magistral\w* (?:ponovo )?otvoren|kvalitet\w* vazduha|kontaminira|evakuisan\w* gradan)/.test(
      title,
    ) && /\b(ugrozen|evakui|pomoc|pozar|eksplozij|poplav|baric)/.test(evidence);
  if (!response && !(incident.test(title) && publicImpact.test(evidence)))
    return;
  if (
    foreign.test(evidence) ||
    ![domestic, places, emergencyPlace].some((pattern) =>
      pattern.test(evidence),
    )
  )
    return "review";
  return "standard";
}

// Require a concrete public issue before spending a review slot on a new
// regional story. Run this after matching so corroborating links cost no slot.
function publicIssue(
  title: string,
  evidence: string,
  emergency: ReturnType<typeof emergencyCoverage>,
) {
  if (
    /\b(podkast|konkurs za|nagrad\w* za|pehar|festival|koncert|predstava\b|parkiran\w* vozil|sistem\w* za gasenje|humanitarn|vremensk\w* prognoz)/.test(
      title,
    )
  )
    return false;
  return (
    !!emergency ||
    relevant(title) ||
    /\b(uzbunjivac|zloupotreb|namesten\w* tender|pranj\w* novca|javn\w* nabav|javn\w* novc|korupc|pronever|kriminaln\w* grup|ostavk|krivicn\w* prijav|napad\w* na novinar|pretnj\w* novinar|slobod\w* medij|cenzur|izborn\w* nepravilnost|kfor|policijsk\w* operacij|pretres\w* stanova|briselsk\w* dijalog|vanredn\w* situacij)/.test(
      evidence,
    )
  );
}

// Only link same-day fire reports with the same facility contents and town.
function warehouseFire(text: string) {
  if (
    !/\bpozar\b/.test(text) ||
    /\b(nov[ia]? |drugi |ponovo |jos jedan |nije |nema )pozar\b/.test(text)
  )
    return;
  const material = text.match(/\bskladist\w* (?:starih |pun\w* )?(\w+)\b/)?.[1];
  if (!material || /^(u|na|kod|sa|iz|za|i)$/.test(material)) return;
  const town = [...text.matchAll(/\bu ((?:novom )?[a-z]+u)\b/g)]
    .map((match) => match[1])
    .find((place) =>
      [domestic, places, emergencyPlace].some((pattern) => pattern.test(place)),
    );
  if (town) return town + ":" + material;
}

const mediaLabel =
  /^(?:[\[(]?(?:VIDEO|FOTO|ВИДЕО|ФОТО)[\])]?[\s:–-]+)|(?:\s+[\[(]?(?:VIDEO|FOTO|ВИДЕО|ФОТО)[\])]?)$/gu;

export function addNews(
  original: Timeline,
  entries: Candidate[],
  reviewLimit: number | "spending" = 0,
  classify = matchTopic,
  candidateLimit = Infinity,
) {
  const data = structuredClone(original);
  const urls = new Set(
    Object.values(data)
      .flat()
      .flatMap((x) => x.sources.map((s) => articleKey(s.url))),
  );
  const titles = new Set(
    Object.values(data)
      .flat()
      .map((s) => normalizePersonName(s.headline)),
  );
  const resolve = speakerIndex([
    ...entries.map((e) => e.title),
    ...Array.from(new Set(entries.map((e) => e.date))).flatMap((date) =>
      (data[date] ?? []).map((r) => r.headline),
    ),
  ]);
  const added: Candidate[] = [];
  const attached: Candidate[] = [];
  for (const entry of entries) {
    const { url, date, time, name } = entry;
    const headline = cyrillic(
      entry.title
        .replace(/&quot;|&#34;/gi, '"')
        .replace(mediaLabel, "")
        .trim(),
    );
    const normalized = normalizePersonName(headline);
    const official = ["РИК", "ОДИХР"].includes(name);
    const spending = publicSpending(entry);
    const sponsorship = /\bsponzor/.test(normalized);
    const topic = classify(normalized);
    if (topic?.mode === "exclude") continue;
    const included = topic?.mode === "include";
    const local =
      included ||
      official ||
      ["Влада Србије", "Народна скупштина"].includes(name) ||
      (name === "РТС" && url.includes("/vesti/politika/"));
    if (name === "Студентска листа" && !entry.social) continue;
    if (
      urls.has(articleKey(url)) ||
      headline.length < 18 ||
      headline.length > 210 ||
      /[a-z<>\u202a-\u202e\u2066-\u2069]|\.\.\.|…/i.test(headline) ||
      (sponsorship && !spending) ||
      exclude.test(normalized)
    )
      continue;
    const privateCase =
      /\b(pritvor|tuzilas|sud\b|vjt|ojt|presud|optuz)/.test(normalized) &&
      !/\b(javn|korup|mito|vlast|glas|minist|poslan|izbor|funkcion|predsed|student|protest|budzet|opstin|politi|stranac|vucic|odborn|gradonac|prve iskre|baric|zloupotreb|pritis|novinar)/.test(
        normalized,
      );
    const links = [
      { label: name + " — " + headline, url },
      ...(entry.social ?? []),
    ];
    const fight = assemblyFight({
      headline,
      sources: links,
      summary: entry.description || entry.excerpt,
    });
    const fire = warehouseFire(normalized);
    const match = data[date]?.find(
      (x) =>
        matchingHeadline(x.headline, headline, resolve) ||
        (x.automatic &&
          !entry.social &&
          (sameQuoteExcerpt(x.headline, headline, resolve) ||
            (fight &&
              sameFight(assemblyFight(x), fight) &&
              compatibleActions(x.headline, headline)))) ||
        ((x.automatic || fire) &&
          x.sources.some((s) => {
            const other = s.label.split(" — ").slice(1).join(" — ");
            return (
              (x.automatic && matchingHeadline(other, headline, resolve)) ||
              (fire &&
                fire === warehouseFire(normalizePersonName(other)) &&
                compatibleActions(other, headline))
            );
          })),
    );
    if (match) {
      const known = new Set(match.sources.map((s) => articleKey(s.url)));
      for (const link of links) {
        const key = articleKey(link.url);
        if (!known.has(key)) {
          match.sources.push(
            link.url === url && time
              ? { ...link, reportedDate: date, reportedAt: time }
              : link,
          );
          known.add(key);
          urls.add(key);
        }
      }
      attached.push(entry);
      continue;
    }
    if (added.length >= candidateLimit || titles.has(normalized)) continue;
    const evidence =
      normalized +
      " " +
      normalizePersonName(entry.description ?? entry.excerpt ?? "");
    // A nationality reference in a foreign report does not establish a domestic link.
    const additional = additionalPublishers.has(name);
    const linked =
      included ||
      domestic.test(evidence.replace(/\bsrpske nacionalnosti\b/g, "")) ||
      places.test(evidence);
    if (
      (foreign.test(evidence) ||
        (additional && /\b(senat sad|kongres sad)\b/.test(normalized))) &&
      !linked &&
      !entry.social
    )
      continue;
    // Named domestic actors and a concrete civic action must both be present.
    const civicAction =
      (/\bstudent\w* u blokadi\b/.test(normalized) &&
        /\b(izbor|mandat|protest|saopst|zahtev)/.test(normalized) &&
        linked) ||
      (/\bistrag/.test(normalized) &&
        /\b(prv\w* iskr\w*|baric)\b/.test(normalized) &&
        /\b(institucij|tuzilas|nadlezn|nezavisn)/.test(normalized) &&
        linked) ||
      (/\b(gradonacel|urbanist|odbornik|predsednik opstin)/.test(normalized) &&
        /\b(podneo|podnela|prihvacena)\s+ostavk/.test(normalized) &&
        (domestic.test(normalized) || places.test(normalized)));
    const emergency = emergencyCoverage(entry);
    if (
      additional &&
      !spending &&
      !included &&
      !publicIssue(normalized, evidence, emergency)
    )
      continue;
    const reviewOnly =
      !entry.social &&
      (sponsorship ||
        (additional && emergency !== "standard") ||
        privateCase ||
        foreign.test(evidence) ||
        (!civicAction &&
          emergency !== "standard" &&
          ((!official && !included && !relevant(normalized)) ||
            (!local && !domestic.test(normalized)))));
    if (reviewOnly) {
      const specialist =
        local ||
        spending ||
        ["БИРН", "КРИК", "ЦИНС", "ЦРТА", "Истиномер"].includes(name) ||
        (name === "Радар" &&
          /^https:\/\/radar\.nova\.rs\/(drustvo|politika|ekonomija)\//.test(
            url,
          ));
      if (
        (reviewLimit === "spending" ? !spending : !reviewLimit) ||
        !(
          included ||
          additional ||
          specialist ||
          emergency ||
          civic(evidence) ||
          (linked && relevant(evidence))
        )
      )
        continue;
      if (typeof reviewLimit === "number") reviewLimit--;
    }
    (data[date] ??= []).push({
      headline,
      automatic: true,
      ...(time ? { reportedAt: time } : {}),
      sources: links,
    });
    urls.add(articleKey(url));
    titles.add(normalized);
    added.push(reviewOnly ? { ...entry, reviewOnly: true } : entry);
  }
  timelineSchema.parse(data);
  return { data, added, attached };
}
