import {
  archiveMonths,
  timelineDate,
  type Report,
  type Timeline,
} from "./timeline-model";

function escape(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function hourOf(report: Report) {
  return (report.reportedAt ?? report.estimatedEventTime)?.slice(0, 2);
}

export function hourHeading(day: Report[], index: number) {
  if (index === 0) return;
  const hour = hourOf(day[index]);
  if (hour === hourOf(day[index - 1])) return;
  return hour ? `${hour}ч` : "Без наведеног времена";
}

export function reportTime(time?: string, estimate?: string) {
  if (estimate) {
    return `<span class="timeline-time" title="Приближно време догађаја"><span aria-hidden="true">≈${estimate}</span><span class="sr-only">Догађај око ${estimate}</span></span>`;
  }
  return time
    ? `<time class="timeline-time" datetime="${time}">${time}</time>`
    : '<span class="timeline-time" title="Време објаве није познато"><span aria-hidden="true">—:—</span><span class="sr-only">Време објаве није познато</span></span>';
}

export function reportCount(count: number) {
  return count % 10 === 1 && count % 100 !== 11
    ? `${count} вест`
    : `${count} вести`;
}

const iconHosts = new Set([
  "021.rs",
  "apnews.com",
  "autonomija.info",
  "balkans.aljazeera.net",
  "beta.rs",
  "birn.rs",
  "blic.rs",
  "cenzolovka.rs",
  "cins.rs",
  "crta.plus",
  "crta.rs",
  "danas.rs",
  "espreso.co.rs",
  "euronews.rs",
  "fonet.rs",
  "glassumadije.rs",
  "insajder.net",
  "istinomer.rs",
  "juznevesti.com",
  "kossev.info",
  "krik.rs",
  "maglocistac.rs",
  "masina.rs",
  "mondo.rs",
  "n1info.rs",
  "nezavisne.com",
  "nezavisno.com",
  "nin.rs",
  "nova.rs",
  "novaekonomija.rs",
  "objektiv.rs",
  "odihr.osce.org",
  "otvoreno24.rs",
  "pistaljka.rs",
  "politika.rs",
  "radar.nova.rs",
  "raskrikavanje.rs",
  "rtrs.tv",
  "rts.rs",
  "rtv.rs",
  "rtvnp.rs",
  "scp-ks.org",
  "sd.rs",
  "slobodnaevropa.org",
  "srbija.gov.rs",
  "studenti.org.rs",
  "tanjug.rs",
  "tip.rs",
  "voice.org.rs",
  "vreme.com",
  "x.com",
  "youtube.com",
]);

// These institutions share the state crest. Some offices publish no usable favicon.
const stateHosts = new Set([
  "parlament.gov.rs",
  "rik.parlament.gov.rs",
  "beograd.vjt.rs",
  "nis.vjt.rs",
  "novisad.vjt.rs",
  "prvo.ojt.rs",
  "trece.ojt.rs",
  "tok.jt.rs",
  "mss.jt.rs",
]);

function sourceIcon(url: string) {
  const host = new URL(url).hostname.replace(/^www\./, "");
  const publisher = stateHosts.has(host)
    ? "srbija.gov.rs"
    : host === "admin.rts.rs"
      ? "rts.rs"
      : host;
  return iconHosts.has(publisher)
    ? `<img src="/news-icons/${publisher}.png" alt="" width="14" height="14" loading="lazy">`
    : "";
}

function sourceLinks(
  sources: Timeline[string][number]["sources"],
  print: boolean,
) {
  const names = sources.map(({ label }) => label.split(/ [—·] /, 1)[0]);
  return sources
    .map(({ url, label }, index) => {
      const name = names[index];
      const repeated = names.indexOf(name) !== names.lastIndexOf(name);
      const number = repeated
        ? " " + names.slice(0, index + 1).filter((item) => item === name).length
        : "";
      const text = print ? label : name + number;
      const detail =
        text === label
          ? ""
          : ` title="${escape(label)}" aria-label="${escape(number ? text + " · " + label : label)}"`;
      const icon = print ? "" : sourceIcon(url);
      const style = print
        ? ""
        : ' class="ui-button ui-button-outline ui-button-xs"';
      return `<li><a href="${escape(url)}" target="_blank" rel="noreferrer"${style}${detail}>${icon}${escape(text)}</a></li>`;
    })
    .join("");
}

export function readingLinks(sources: Report["sources"]) {
  return `<ul aria-label="Извори">${sourceLinks(sources, false)}</ul>`;
}

// Keep the full archive for readers without JS, without mounting every row
// while the interactive feed loads.
function initialRows(rows: string[], end: number) {
  if (end < 0 || end >= rows.length) return rows.join("");
  return (
    rows.slice(0, end).join("") +
    "<noscript>" +
    rows.slice(end).join("") +
    "</noscript>"
  );
}

export function timelineView(data: Timeline, selection: string) {
  const months = archiveMonths(data);
  const print = selection === "stampa";
  const current =
    selection && !print ? months.findIndex((m) => m.month === selection) : 0;
  if (current < 0) return;
  const path = (i: number) =>
    i === 0 ? "/vesti" : "/vesti/" + months[i].month;
  const items = months.map(({ id, label, days }, i) =>
    print || i === current
      ? {
          id,
          label,
          initiallyOpen: i === current,
          children: days.map((day) => ({
            id: day.id,
            label: day.label + " · " + data[day.date].length,
          })),
        }
      : { id, label, href: path(i) },
  );
  const reports = (print ? months : [months[current]])
    .map(
      ({ id, label, days }) =>
        `<section id="${id}" class="timeline-month" aria-label="${label}">` +
        initialRows(
          days.map(
            (day, dayIndex) =>
              `<section id="${day.id}" class="timeline-day" data-index-entry="" tabindex="-1" aria-labelledby="${day.id}-naslov">
 <h2 id="${day.id}-naslov"><time datetime="${day.date}">${timelineDate(day.date)}</time></h2>` +
              initialRows(
                data[day.date].map(
                  (
                    { headline, reportedAt, estimatedEventTime, sources },
                    i,
                    reports,
                  ) => {
                    const hour = hourHeading(reports, i);
                    const label = hour && escape(hour);
                    const title = `<h4>${escape(headline)}</h4>`;
                    const links = print
                      ? `<ul aria-label="Извори">${sourceLinks(sources, true)}</ul>`
                      : `<div class="news-sources">${readingLinks(sources)}</div>`;
                    return (
                      (hour
                        ? `<h3 class="timeline-hour">${reportedAt || estimatedEventTime ? `<span>${label}</span>` : label}</h3>`
                        : "") +
                      `<article class="timeline-event">${reportTime(reportedAt, estimatedEventTime)}` +
                      (print
                        ? "<div>" + title + links
                        : `<div class="news-body"><details><summary>${title}</summary>${links}</details>`) +
                      "</div></article>"
                    );
                  },
                ),
                print || dayIndex
                  ? -1
                  : data[day.date].findIndex(
                      (_, i, rows) => !!hourHeading(rows, i),
                    ),
              ) +
              "</section>",
          ),
          print ? -1 : 1,
        ) +
        "</section>",
    )
    .join("");
  const nav = print
    ? ""
    : '<nav class="timeline-archive-links" aria-label="Архива вести">' +
      months
        .map((m, i) =>
          Math.abs(i - current) === 1
            ? `<a href="${path(i)}">${m.label}</a>`
            : "",
        )
        .join("") +
      '<a href="/vesti/stampa">Све вести за штампу</a></nav>';
  return {
    edition: print
      ? null
      : {
          month: months[current].month,
          data: Object.fromEntries(
            months[current].days.map(({ date }) => [date, data[date]]),
          ),
          latest: current === 0,
        },
    items,
    html: reports + nav,
    label: months[current].label,
    canonical: print ? "/vesti/stampa" : path(current),
  };
}
export type TimelineView = NonNullable<ReturnType<typeof timelineView>>;
