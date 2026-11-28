import type {
  Election,
  ElectionResult,
  ElectionSource,
} from "../../src/lib/elections-types";

const rzsDates: ElectionSource = {
  title: "РЗС · Списак избора и референдума",
  href: "https://stat.gov.rs/sr-cyrl/oblasti/izbori/spisak-izbora-i-referenduma/",
};
const rzsLocal: ElectionSource = {
  title: "РЗС · Подаци о локалним изборима",
  href: "https://www.stat.gov.rs/sr-cyrl/oblasti/izbori/lokalni-izbori/",
};
const localResults2024: ElectionSource = {
  title: "РЗС · Локални избори 2024, резултати по градовима и општинама",
  href: "https://publikacije.stat.gov.rs/G2024/Pdf/G20246012.pdf",
};

function provincial(
  year: number,
  dateLabel: string,
  href: string,
  result?: { name: string; seats: number },
  suffix = "",
): Election {
  return {
    id: `vojvodina-${year}${suffix}`,
    year,
    dateLabel,
    kind: "provincial",
    level: "provincial",
    title: "Избори за Скупштину АП Војводине",
    outcome: result
      ? `Листа „${result.name}“ освојила је ${result.seats} од 120 мандата.`
      : "Бирани су посланици покрајинске скупштине. Расподела је у извештају ПИК-а.",
    details:
      "Покрајинска изборна комисија (ПИК) објавила је резултате за Војводину.",
    results: result ? [result] : undefined,
    sources: [
      { title: "Покрајинска изборна комисија · Изборни резултати", href },
    ],
  };
}

const earlyPik = "https://pik.skupstinavojvodine.gov.rs/Strana/rezultatiarhiva";

const provincialElections = [
  provincial(
    2023,
    "17. децембар",
    "https://www.puma.vojvodina.gov.rs/SL/2024/03/03_2024.pdf",
    { name: "Александар Вучић – Војводина не сме да стане", seats: 66 },
  ),
  provincial(
    2020,
    "21. јун",
    "https://pik.skupstinavojvodine.gov.rs/sadrzaj/2020Rezultati.pdf",
    { name: "Александар Вучић – За нашу децу", seats: 76 },
  ),
  provincial(
    2016,
    "24. април",
    "https://pik.skupstinavojvodine.gov.rs/Aktuelnost?izbori=2016&page=3",
    { name: "Александар Вучић – Србија побеђује", seats: 63 },
  ),
  provincial(
    2012,
    "6. и 20. мај",
    "https://pik.skupstinavojvodine.gov.rs/Strana/rezultati2012?izbori=2012",
  ),
  provincial(
    2008,
    "11. и 25. мај",
    "https://pik.skupstinavojvodine.gov.rs/Strana/izbori2008?izbori=2008",
  ),
  provincial(
    2004,
    "19. септембар и 3. октобар",
    "https://pik.skupstinavojvodine.gov.rs/Strana/izbori2004?izbori=2004",
  ),
  provincial(
    2000,
    "24. септембар и 8. октобар",
    "https://pik.skupstinavojvodine.gov.rs/sadrzaj/12000.pdf",
  ),
  provincial(1996, "3. и 17. новембар", earlyPik),
  provincial(1992, "20. децембар", earlyPik, undefined, "-decembar"),
  provincial(
    1992,
    "31. мај и 14. јун",
    "https://pik.skupstinavojvodine.gov.rs/sadrzaj/1jun%201992.pdf",
    undefined,
    "-maj",
  ),
];

function local(
  year: number,
  dateLabel: string,
  sources: ElectionSource[],
  suffix = "",
  title = "Избори за одборнике градова и општина",
): Election {
  return {
    id: `lokalni-${year}${suffix}`,
    year,
    dateLabel,
    kind: "local",
    level: "local",
    title,
    outcome:
      "Исход се утврђивао посебно у сваком граду или општини где је било гласања.",
    sources,
  };
}

const belgradeResults: ElectionResult[] = [
  {
    name: "Александар Вучић – Београд сутра",
    seats: 64,
    votes: 387326,
    share: 52.77,
  },
  {
    name: "Др Саво Манојловић – И ја сам Београд – Крени-промени",
    seats: 21,
    votes: 129868,
    share: 17.69,
  },
  { name: "Бирамо Београд", seats: 14, votes: 89430, share: 12.18 },
  { name: "Ми снага народа", seats: 10, votes: 59805, share: 8.15 },
  {
    name: "Руска странка – Срби и Руси браћа заувек",
    seats: 1,
    votes: 8509,
    share: 1.16,
  },
];

export const regionalElections: Election[] = [
  ...provincialElections,
  {
    id: "beograd-2024",
    year: 2024,
    dateLabel: "2. јун",
    kind: "local",
    level: "local",
    title: "Избори за Скупштину града Београда",
    outcome:
      "Листа „Александар Вучић – Београд сутра“ освојила је 64 од 110 мандата.",
    details:
      "Градска изборна комисија усвојила је укупан извештај 14. јуна. Табела приказује свих пет листа које су добиле мандате.",
    results: belgradeResults,
    sources: [
      {
        title: "Градска изборна комисија Београда · Укупан извештај",
        href: "https://www.beograd.rs/cir/beoinfo-vesti/a103829/Gradska-izborna-komisija-usvojila-Ukupan-izvestaj-o-rezultatima-izbora.html",
      },
    ],
  },
  local(2024, "2. јун", [localResults2024]),
  local(2023, "17. децембар", [localResults2024]),
  local(2022, "3. април", [localResults2024]),
  local(2020, "21. јун", [rzsLocal]),
  local(2016, "24. април", [rzsLocal, rzsDates]),
  local(2012, "6. мај", [rzsLocal, rzsDates]),
  local(2008, "11. мај", [rzsLocal, rzsDates]),
  local(
    2004,
    "19. септембар",
    [rzsLocal, rzsDates],
    "-predsednici",
    "Непосредни избори за председнике општина и градоначелнике",
  ),
  local(2004, "19. септембар", [rzsLocal, rzsDates]),
  local(2000, "24. септембар", [rzsDates]),
  local(1996, "3. и 17. новембар", [
    rzsDates,
    {
      title: "РЗС · Одборници скупштина општина, табела 2.7–4",
      href: "https://publikacije.stat.gov.rs/G2008/Pdf/G20082002.pdf",
    },
  ]),
  local(1992, "20. децембар", [rzsDates], "-decembar"),
  local(1992, "31. мај", [rzsDates], "-maj"),
];
