import Link from "next/link";
import { PageIndex, PageIndexDrawer } from "@/components/page-index";
import {
  timeline,
  timelineMonths,
  timelinePath,
  weekdayFormat,
  type TimelineMonth,
} from "@/lib/political-timeline";
import "./timeline.css";

function TimelineIntro() {
  return (
    <header className="timeline-intro">
      <h1>Политичка хронологија</h1>
      <p className="heading-description">
        Изабрани догађаји у Србији. Време објаве је приказано по београдском
        времену.
      </p>
    </header>
  );
}

function MonthReports({
  month: { id, label, days },
}: {
  month: TimelineMonth;
}) {
  return (
    <section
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
          {timeline[day.date].map(({ headline, reportedAt, sources }) => (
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
          ))}
        </section>
      ))}
    </section>
  );
}

function MonthLinks({ month }: { month: TimelineMonth }) {
  const position = timelineMonths.indexOf(month);
  const neighbours = timelineMonths
    .slice(Math.max(0, position - 1), position + 2)
    .filter((item) => item !== month);
  return (
    <nav className="timeline-archive-links" aria-label="Преглед хронологије">
      {neighbours.map((item) => (
        <a key={item.id} href={timelinePath(item)}>
          {item.label}
        </a>
      ))}
      <Link href="/hronologija/stampa" prefetch={false}>
        Цела хронологија за штампу
      </Link>
    </nav>
  );
}

export function TimelineArchive({ month }: { month?: TimelineMonth }) {
  const visibleMonths = month ? [month] : timelineMonths;
  const items = timelineMonths.map((item) =>
    !month || item === month
      ? {
          id: item.id,
          label: item.label,
          initiallyOpen: item === visibleMonths[0],
          children: item.days.map((day) => ({
            id: day.id,
            label: `${day.label} · ${timeline[day.date].length}`,
          })),
        }
      : { id: item.id, label: item.label, href: timelinePath(item) },
  );
  const index = {
    items,
    contentId: "hronologija",
    barId: "izbor-datuma",
    title: "Изабери датум",
    label: "Архива по датумима",
  };
  return (
    <main id="main" className="workspace timeline-page">
      <TimelineIntro />
      <div id={index.barId} className="page-index-trigger timeline-date-bar">
        <PageIndexDrawer {...index} />
      </div>
      <div className="timeline-layout">
        <PageIndex {...index} jumpOnGroupOpen />
        <div id={index.contentId}>
          {visibleMonths.map((item) => (
            <MonthReports key={item.id} month={item} />
          ))}
          {month && <MonthLinks month={month} />}
        </div>
      </div>
    </main>
  );
}
