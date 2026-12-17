import type { Source } from "./news-publisher";

// These feeds supplement existing stories. New events need editorial approval
// unless the established emergency rules identify an immediate public risk.
const additional: Record<number, Source> = {
  52: {
    name: "Пиштаљка",
    url: "https://pistaljka.rs/rss",
    paths: /^\/home\/read\/\d+\/?$/,
    dateOnly: true,
  },
  53: { name: "ВОЈС", url: "https://voice.org.rs/feed/" },
  54: {
    name: "Нова економија",
    url: "https://novaekonomija.rs/feed",
    paths: /^\/(vesti-iz-zemlje|price-i-analize|istrazivanja)\//,
  },
  55: {
    name: "Јужне вести",
    url: "https://www.juznevesti.com/feed/",
    paths: /^\/(politika|drustvo|ekonomija|hronika|istrazujemo)\//,
  },
  56: { name: "КоССев", url: "https://kossev.info/feed/" },
  57: {
    name: "Цензоловка",
    url: "https://www.cenzolovka.rs/feed/",
    paths:
      /^\/(drzava-i-mediji|pritisci-i-napadi|vesti|etika|pravna-zastita)\//,
  },
  58: { name: "Раскрикавање", url: "https://raskrikavanje.rs/feed/" },
  59: { name: "Аутономија", url: "https://autonomija.info/feed/" },
  60: {
    name: "Маглочистач",
    url: "https://www.maglocistac.rs/feed",
    paths:
      /^\/(subotica|backa-topola|politika|u-fokusu|drustvo|vojvodina|srbija)\//,
  },
};
export const additionalPublishers = new Set(
  Object.values(additional).map((source) => source.name),
);

// IDs correspond to editorial source selections. Keep credentials and URL overrides out of the input.
export const sources: Record<number, Source> = {
  1: {
    name: "Влада Србије",
    url: "https://www.srbija.gov.rs/",
    format: "official",
    paths: /^\/vest\/\d+\//,
  },
  2: {
    name: "Народна скупштина",
    url: "https://www.parlament.gov.rs/",
    format: "assembly",
    paths: /\.\d+\.\d+\.html$/,
  },
  3: {
    name: "РИК",
    url: "https://www.rik.parlament.gov.rs/",
    format: "official",
    paths: /^\/vest\/\d+\//,
  },
  4: {
    name: "РТС",
    url: "https://www.rts.rs/vesti/politika/rss.html",
    paths: /^\/vesti\/politika\//,
  },
  5: {
    name: "РТС",
    url: "https://www.rts.rs/vesti/drustvo/rss.html",
    paths: /^\/vesti\/drustvo\//,
  },
  6: {
    name: "РТС",
    url: "https://www.rts.rs/vesti/hronika/rss.html",
    paths: /^\/vesti\/hronika\//,
  },
  7: { name: "Бета", url: "https://beta.rs/rss", paths: /^\/content\/\d+/ },
  8: {
    name: "НИН",
    url: "https://www.nin.rs/rss/politika",
    paths: /^\/politika\//,
  },
  9: {
    name: "НИН",
    url: "https://www.nin.rs/rss/drustvo",
    paths: /^\/drustvo\//,
  },
  10: {
    name: "Радио Слободна Европа",
    url: "https://www.slobodnaevropa.org/api/zototl-vomx-tpepomq",
    paths: /^\/a\//,
  },
  11: {
    name: "021",
    url: "https://www.021.rs/rss/all",
    paths: /^\/(info\/(srbija|vojvodina)|novi-sad)\//,
  },
  12: { name: "КРИК", url: "https://www.krik.rs/feed/" },
  13: { name: "ЦИНС", url: "https://www.cins.rs/feed/" },
  14: { name: "Машина", url: "https://www.masina.rs/feed/" },
  15: { name: "Н1", url: "https://n1info.rs/feed/", paths: /^\/vesti\// },
  16: { name: "БИРН", url: "https://birn.rs/", format: "birn" },
  17: {
    name: "Данас",
    url: "https://www.danas.rs/rubrika/politika/feed/",
    paths: /^\/vesti\/politika\//,
  },
  18: {
    name: "Нова",
    url: "https://nova.rs/feed/",
    paths: /^\/vesti\/(politika|drustvo)\//,
  },
  19: { name: "Време", url: "https://vreme.com/feed/" },
  20: { name: "Инсајдер", url: "https://insajder.net/feed.xml" },
  22: {
    name: "РТВ",
    url: "https://www.rtv.rs/sr_ci/politika",
    format: "rtv",
    paths: /^\/sr_ci\/politika\//,
  },
  26: { name: "Радар", url: "https://radar.nova.rs/feed/" },
  27: { name: "ЦРТА", url: "https://crta.rs/feed/" },
  29: {
    name: "ОДИХР",
    url: "https://odihr.osce.org/sr/odihr/elections/serbia",
    format: "odihr",
    paths: /^\/sr\/odihr\/\d+$/,
  },
  50: { name: "Истиномер", url: "https://www.istinomer.rs/feed/" },
  51: {
    name: "Студентска листа",
    url: "https://studenti.org.rs/vesti/",
    format: "students",
    paths: /^\/vesti\/[^/]+\/$/,
  },
  ...additional,
};

export async function readFeed(
  source: Source,
  download: (url: string, source: Source) => Promise<string>,
  delay = 1000,
) {
  try {
    return await download(source.url, source);
  } catch (error) {
    if (!(
      error instanceof TypeError ||
      (error instanceof Error &&
        (error.name === "TimeoutError" ||
          /^HTTP (408|500|502|503|504)$/.test(error.message)))
    ))
      throw error;
    console.warn("Retrying unavailable news feed", source.name);
    await new Promise((resolve) => setTimeout(resolve, delay));
    return download(source.url, source);
  }
}
