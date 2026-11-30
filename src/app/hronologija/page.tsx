import { z } from "zod";
import publishedTimeline from "../../../content/political-timeline.json";
import { PageIndex, PageIndexDrawer } from "@/components/page-index";
import { siteMetadata } from "@/lib/social-metadata";
import "./timeline.css";

export const metadata = {
  ...siteMetadata("/hronologija"),
  title: "Хронологија",
  description:
    "Политички догађаји у Србији по датумима, са извештајима са терена, временом објаве и изворима.",
};

const event = z.object({
  headline: z.string().trim().min(1),
  reportedAt: z.iso.time({ precision: -1 }).optional(),
  sources: z
    .array(z.object({ label: z.string().trim().min(1), url: z.httpUrl() }))
    .min(1),
});
const timeline = z
  .record(z.iso.date(), z.array(event).min(1))
  .parse(publishedTimeline);

function formatter(options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("sr-Cyrl-RS", { ...options, timeZone: "UTC" });
}
const monthFormat = formatter({ year: "numeric", month: "long" });
const dayFormat = formatter({ day: "numeric", month: "long" });
const weekdayFormat = formatter({ weekday: "long" });

function archiveMonths() {
  const months = new Map<string, string[]>();
  for (const date of Object.keys(timeline).sort().reverse()) {
    const month = date.slice(0, 7);
    const days = months.get(month);
    if (days) days.push(date);
    else months.set(month, [date]);
  }
  return Array.from(months, ([month, dates]) => {
    const name = monthFormat.format(new Date(dates[0]));
    return {
      id: `mesec-${month}`,
      label: name[0].toUpperCase() + name.slice(1),
      days: dates.map((date) => ({
        id: `dan-${date}`,
        date,
        label: dayFormat.format(new Date(date)),
      })),
    };
  });
}

export default function TimelinePage() {
  const months = archiveMonths();
  const index = {
    items: months.map(({ id, label, days }) => ({
      id,
      label,
      children: days.map((day) => ({
        id: day.id,
        label: `${day.label} · ${timeline[day.date].length}`,
      })),
    })),
    contentId: "hronologija",
    barId: "izbor-datuma",
    title: "Изабери датум",
    label: "Архива по датумима",
  };
  return (
    <main id="main" className="workspace timeline-page">
      <header className="timeline-intro">
        <h1>Политичка хронологија</h1>
        <p className="heading-description">
          Изабрани догађаји у Србији. Време објаве је приказано по београдском
          времену.
        </p>
      </header>
      <div id={index.barId} className="page-index-trigger timeline-date-bar">
        <PageIndexDrawer {...index} />
      </div>
      <div className="timeline-layout">
        <PageIndex {...index} jumpOnGroupOpen />
        <div id={index.contentId}>
          {months.map(({ id, label, days }) => (
            <section
              key={id}
              id={id}
              className="timeline-month"
              aria-labelledby={`${id}-naslov`}
            >
              <h2 id={`${id}-naslov`}>{label}</h2>
              {days.map((day) => (
                <section
                  key={day.id}
                  id={day.id}
                  className="timeline-day"
                  data-index-entry=""
                  tabIndex={-1}
                  aria-labelledby={`${day.id}-naslov`}
                >
                  <h3 id={`${day.id}-naslov`}>
                    <time dateTime={day.date}>{day.label}</time>{" "}
                    <span>· {weekdayFormat.format(new Date(day.date))}</span>
                  </h3>
                  {timeline[day.date].map(
                    ({ headline, reportedAt, sources }) => (
                      <article key={headline} className="timeline-event">
                        {reportedAt && (
                          <time className="timeline-time" dateTime={reportedAt}>
                            {reportedAt}
                          </time>
                        )}
                        <div>
                          <h4>{headline}</h4>
                          <ul aria-label="Извори">
                            {sources.map(({ label, url }) => (
                              <li key={url}>
                                <a href={url} target="_blank" rel="noreferrer">
                                  {label}
                                </a>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </article>
                    ),
                  )}
                </section>
              ))}
            </section>
          ))}
        </div>
      </div>
    </main>
  );
}
