import { archiveMonths, weekdayFormat, type Timeline } from "./timeline-model";

function escape(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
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
        `<section id="${id}" class="timeline-month" aria-labelledby="${id}-naslov"><h2 id="${id}-naslov">${label}</h2>` +
        days
          .map(
            (day) =>
              `<section id="${day.id}" class="timeline-day" data-index-entry="" tabindex="-1" aria-labelledby="${day.id}-naslov">
 <h3 id="${day.id}-naslov"><time datetime="${day.date}">${day.label}</time> <span>· ${weekdayFormat.format(new Date(day.date))}</span></h3>` +
              data[day.date]
                .map(
                  ({ headline, reportedAt, sources }) =>
                    `<article class="timeline-event">${reportedAt ? `<time class="timeline-time" datetime="${reportedAt}">${reportedAt}</time>` : ""}<div><h4>${escape(headline)}</h4><ul aria-label="Извори">` +
                    sources
                      .map(
                        ({ url, label }) =>
                          `<li><a href="${escape(url)}" target="_blank" rel="noreferrer">${escape(label)}</a></li>`,
                      )
                      .join("") +
                    "</ul></div></article>",
                )
                .join("") +
              "</section>",
          )
          .join("") +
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
    items,
    html: reports + nav,
    label: months[current].label,
    canonical: print ? "/vesti/stampa" : path(current),
  };
}
export type TimelineView = NonNullable<ReturnType<typeof timelineView>>;
