import { provincialElections } from "./provincial";
import { recentLocalElections } from "./local-recent";
import type { Election, ElectionSource } from "../../src/lib/elections-types";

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
  href: "https://publikacije.stat.gov.rs/G2024/pdf/G20246012.pdf",
};

const historicalCouncils: ElectionSource = {
  title: "РЗС · Мандати у скупштинама општина, табела 2.7–4",
  href: "https://publikacije.stat.gov.rs/G2008/Pdf/G20082002.pdf",
};

const localResults2008: ElectionSource = {
  title: "РЗС · Локални избори 2008, кандидати и одборници",
  href: "https://publikacije.stat.gov.rs/G2009/Pdf/G20096005.pdf",
};
const localResults2016: ElectionSource = {
  title: "РЗС · Локални избори 2016, поређење изборних циклуса",
  href: "https://publikacije.stat.gov.rs/G2016/Pdf/G20166005.pdf",
};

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

function councilCycle(
  year: number,
  date: string,
  candidates: number,
  seats: number,
  turnout: number,
  source: ElectionSource,
): Election {
  const format = new Intl.NumberFormat("sr-Cyrl").format;
  return {
    ...local(year, date, [source, rzsDates]),
    outcome: `У овом изборном циклусу кандидовало се ${format(candidates)} људи. Изабрано је ${format(seats)} одборника.`,
    participation: { turnout, label: "Циклус локалних избора према РЗС" },
  };
}

export const regionalElections: Election[] = [
  ...provincialElections,
  ...recentLocalElections,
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
      "СПС је у децембру 2023. имао засебну листу, а у јуну 2024. кандидате на заједничкој листи „Београд сутра“. Пет од четрнаест листа ушло је у градску скупштину.",
    totalSeats: 110,
    resultScope: "Град Београд",
    resultCoverage: "all",
    shareBasis: "ballotsCast",
    participation: {
      registered: 1602150,
      attended: 738883,
      ballotsCast: 734046,
      validBallots: 720096,
    },
    results: [
      {
        name: "Александар Вучић – Београд сутра",
        votes: 387326,
        seats: 64,
      },
      {
        name: "Саво Манојловић – И ја сам Београд – Крени-промени",
        votes: 129868,
        seats: 21,
      },
      {
        name: "Бирамо Београд – Добрица Веселиновић – Милош Павловић",
        votes: 89430,
        seats: 14,
      },
      {
        name: "Ми снага народа – Бранимир Несторовић",
        votes: 59805,
        seats: 10,
      },
      {
        name: "Руска странка – Срби и Руси браћа заувек",
        votes: 8509,
        seats: 1,
      },
      {
        name: "За зелени Београд – Кад ако не сад – Дејан Жујовић",
        votes: 8485,
        seats: 0,
      },
      {
        name: "Ми – Глас из народа",
        votes: 6911,
        seats: 0,
      },
      {
        name: "Саша Радуловић – Доста је било – Решење за промену",
        votes: 6887,
        seats: 0,
      },
      {
        name: "1 од 5 милиона – Београдски фронт – Ритам града",
        votes: 6567,
        seats: 0,
      },
      {
        name: "Група грађана „Ћале, ово је за тебе“",
        votes: 5485,
        seats: 0,
      },
      {
        name: "Народна листа – Кључ за победу",
        votes: 4213,
        seats: 0,
      },
      {
        name: "Унија Рома Србије – За Београд",
        votes: 3325,
        seats: 0,
      },
      {
        name: "Београд наш град – Коалиција СНАГА",
        votes: 2311,
        seats: 0,
      },
      {
        name: "Београд је свет(а) – Усаме Зукорлић",
        votes: 974,
        seats: 0,
      },
    ],
    sources: [
      {
        title: "Градска изборна комисија Београда · Укупан извештај за 2024.",
        href: "https://static.beograd.rs/Binary/6671/Izvestaj-o-rezultatima-izbora-za-odbornike-Skupstine-grada-Beograda-odrzanim-2.-juna-2024.-godine.pdf",
      },
      {
        title: "Град Београд · Састав коалиције „Београд сутра“",
        href: "https://www.beograd.rs/cir/beoinfo-vesti/a103490/Proglasena-lista-broj-1-Aleksandar-Vucic-Beograd-sutra.html",
      },
    ],
  },
  {
    id: "beograd-2023",
    year: 2023,
    dateLabel: "17. децембар",
    kind: "local",
    level: "local",
    title: "Избори за Скупштину града Београда",
    outcome:
      "Листа „Београд не сме да стане“ добила је 49 места, а „Србија против насиља“ 43.",
    details:
      "За већину у градској скупштини потребно је 56 од 110 места. Укупан извештај обухвата и поновљено гласање 30. децембра.",
    totalSeats: 110,
    resultScope: "Град Београд",
    resultCoverage: "all",
    shareBasis: "ballotsCast",
    participation: {
      registered: 1613369,
      attended: 942345,
      ballotsCast: 939710,
      validBallots: 919601,
    },
    results: [
      {
        name: "Александар Вучић – Београд не сме да стане",
        votes: 367239,
        seats: 49,
      },
      {
        name: "Србија против насиља – Добрица Веселиновић – Владимир Обрадовић",
        votes: 325429,
        seats: 43,
      },
      {
        name: "Милош Јовановић – НАДА за Београд",
        votes: 56415,
        seats: 7,
      },
      {
        name: "Ми – Глас из народа – Александар Јерковић",
        votes: 50535,
        seats: 6,
      },
      {
        name: "Ивица Дачић – Премијер Србије, Тома Фила – Градоначелник Београда",
        votes: 44671,
        seats: 5,
      },
      {
        name: "Национално окупљање",
        votes: 24213,
        seats: 0,
      },
      {
        name: "Народна странка – Сигуран избор",
        votes: 19141,
        seats: 0,
      },
      {
        name: "ДЈБ – СДС – Отете бебе – Добро јутро Београде",
        votes: 14695,
        seats: 0,
      },
      {
        name: "Ћале, ово је за тебе",
        votes: 4385,
        seats: 0,
      },
      {
        name: "Руска странка – Слободан Николић",
        votes: 3692,
        seats: 0,
      },
      {
        name: "Чедомир Јовановић – Мора другачије",
        votes: 2901,
        seats: 0,
      },
      {
        name: "Да се војска на Косово врати – Миша Вацић",
        votes: 2531,
        seats: 0,
      },
      {
        name: "Србија на Западу – Да се струка пита",
        votes: 2324,
        seats: 0,
      },
      {
        name: "Усаме Зукорлић – Промена је победа",
        votes: 1430,
        seats: 0,
      },
    ],
    sources: [
      {
        title: "Градска изборна комисија Београда · Укупан извештај за 2023.",
        href: "https://static.beograd.rs/Binary/6736/Izvestaj-o-rezultatima-izbora-za-odbornike-Skupstine-grada-Beograda-odrzanih-17.-i-30.-decembra-2023.-godine.pdf",
      },
    ],
  },
  {
    id: "beograd-2022",
    year: 2022,
    dateLabel: "3. април",
    kind: "local",
    level: "local",
    title: "Избори за Скупштину града Београда",
    outcome:
      "Листа „Заједно можемо све“ освојила је 48 од 110 места. „Уједињени за победу Београда“ добили су 26 места, а коалиција „Морамо“ 13.",
    details:
      "Мандате је добило седам од дванаест листа. Коначни резултат укључује поновљено гласање 16. априла на четири бирачка места и 21. априла на два.",
    totalSeats: 110,
    resultScope: "Град Београд",
    resultCoverage: "all",
    shareBasis: "ballotsCast",
    participation: {
      registered: 1600462,
      attended: 925898,
      ballotsCast: 916205,
      validBallots: 897050,
    },
    results: [
      {
        name: "Александар Вучић – Заједно можемо све",
        votes: 348345,
        seats: 48,
      },
      {
        name: "Владета Јанковић – Уједињени за победу Београда",
        votes: 195335,
        seats: 26,
      },
      {
        name: "Морамо – За добар град – Добрица Веселиновић",
        votes: 99078,
        seats: 13,
      },
      {
        name: "Ивица Дачић – Премијер Србије, Тома Фила – Градоначелник Београда",
        votes: 64050,
        seats: 8,
      },
      { name: "Милош Јовановић – НАДА за Београд", votes: 57760, seats: 7 },
      {
        name: "Милица Ђурђевић Стаменковски – Српска странка Заветници",
        votes: 32029,
        seats: 4,
      },
      { name: "Бошко Обрадовић – Двери – ПОКС", votes: 30898, seats: 4 },
      {
        name: "Душко Вујошевић – Борис Тадић – Ајмо људи",
        votes: 26219,
        seats: 0,
      },
      { name: "Суверенисти", votes: 19544, seats: 0 },
      {
        name: "Војислав Шешељ – Српска радикална странка",
        votes: 14674,
        seats: 0,
      },
      { name: "Немања Шаровић – За сав нормалан свет", votes: 5239, seats: 0 },
      {
        name: "Руски мањински савез за Београд – Александар Буханац",
        votes: 3879,
        seats: 0,
      },
    ],
    sources: [
      {
        title: "Градска изборна комисија Београда · Укупан извештај за 2022.",
        href: "https://static.beograd.rs/Binary/5436/Ukupan-izvestaj-o-rezultatima-izbora-za-odbornike-Skupstine-grada-Beograda.pdf",
      },
    ],
  },
  {
    ...local(2024, "2. јун", [localResults2024]),
    outcome:
      "У циклусу који РЗС закључује јунским изборима, 25.111 кандидата надметало се за 6.127 одборничких места. Женама је припало 38,18% мандата.",
    details:
      "Билтен обједињује последње изборе за сваку обухваћену скупштину. Поред 2. јуна 2024, обухвата гласања одржана 2021, 2022. и 2023. године.",
    participation: {
      turnout: 52.07,
      label: "Локални избори 2021–2024. у прегледу РЗС",
    },
  },
  {
    ...local(2023, "17. децембар", [
      localResults2024,
      {
        title: "Влада Србије · Гласање у 65 општина и градова",
        href: "https://www.srbija.gov.rs/vest/755649/zatvorena-biracka-mesta-za-parlamentarne-pokrajinske-i-lokalne-izbore.php",
      },
    ]),
    outcome:
      "Одборници су бирани у 65 градова и општина, међу њима и у Београду. Истог дана одржани су и избори за Народну скупштину и Скупштину Војводине.",
  },
  {
    ...local(2022, "3. април", [localResults2024]),
    outcome:
      "Београд, Бор, Аранђеловац и Кула били су међу градовима и општинама у којима су бирани одборници. За сваку скупштину водио се посебан резултат.",
  },
  councilCycle(2020, "21. јун", 25294, 6174, 49.21, localResults2024),
  councilCycle(2016, "24. април", 41560, 6530, 56.42, localResults2016),
  councilCycle(2012, "6. мај", 53956, 6612, 57.88, localResults2016),
  councilCycle(2008, "11. мај", 50133, 6687, 61.2, localResults2008),
  {
    id: "beograd-gradonacelnik-2004",
    year: 2004,
    dateLabel: "19. септембар и 3. октобар",
    kind: "local",
    level: "local",
    title: "Непосредан избор градоначелника Београда",
    outcome:
      "Ненад Богдановић је у другом кругу добио 8.352 гласа више од Александра Вучића.",
    details:
      "Београђани су непосредно бирали градоначелника. Проценти су преузети из саопштења Градске изборне комисије о коначном исходу другог круга.",
    resultScope: "Београд · други круг",
    resultNameLabel: "Кандидат",
    resultCoverage: "all",
    results: [
      { name: "Ненад Богдановић", votes: 234513, share: 50.19 },
      { name: "Александар Вучић", votes: 226161, share: 48.4 },
    ],
    sources: [
      rzsDates,
      {
        title: "Град Београд · Коначни резултати другог круга",
        href: "https://www.beograd.rs/lat/beoinfo-vesti/a10931/Nenad-Bogdanovic-234.513-Aleksandar-Vucic-226.161-glas.html",
      },
    ],
  },
  local(
    2004,
    "19. септембар",
    [rzsLocal, rzsDates],
    "-predsednici",
    "Непосредни избори за председнике општина и градоначелнике",
  ),
  {
    ...local(2004, "19. септембар", [
      historicalCouncils,
      localResults2024,
      rzsDates,
    ]),
    outcome:
      "У општинским скупштинама Демократска странка добила је 1.224 места, а Српска радикална странка 1.202. Делила су их 22 мандата.",
    details:
      "РЗС је у овој табели сабрао 6.634 одборничка мандата у централној Србији и Војводини. За Косово и Метохију у табели за 2004. нема података.",
    participation: {
      turnout: 40.06,
      label: "Циклус локалних избора према РЗС",
    },
    totalSeats: 6634,
    resultScope: "Општинске скупштине обухваћене табелом РЗС",
    resultNameLabel: "Странка или група",
    resultCoverage: "all",
    results: [
      { name: "Демократска странка", seats: 1224 },
      { name: "Српска радикална странка", seats: 1202 },
      { name: "Социјалистичка партија Србије", seats: 741 },
      { name: "Демократска странка Србије", seats: 661 },
      { name: "Групе грађана", seats: 542 },
      { name: "Покрет снага Србије", seats: 411 },
      { name: "Г17 плус", seats: 312 },
      { name: "Српски покрет обнове", seats: 234 },
      { name: "Нова Србија", seats: 135 },
      { name: "Остали", seats: 1172 },
    ],
  },
  {
    ...local(2000, "24. септембар", [localResults2008, rzsDates]),
    outcome:
      "Одборници су бирани истог дана кад и председник СР Југославије и посланици савезне и покрајинске скупштине.",
    participation: {
      turnout: 74.68,
      label: "Циклус локалних избора према РЗС",
    },
  },
  {
    ...local(1996, "3. и 17. новембар", [
      historicalCouncils,
      rzsDates,
      {
        title: "Народна скупштина · Посебан закон о локалним изборима из 1996.",
        href: "https://www.parlament.gov.rs/narodna-skupstina-/istorijat/posle-drugog-svetskog-rata.938.html",
      },
      {
        title: "Фондација др Зоран Ђинђић · Весна Пешић и коалиција „Заједно“",
        href: "https://www.fondacija-djindjic.org/en/zoran-djindjic/",
      },
    ]),
    outcome:
      "СПС је добио 3.874 одборничка места, а коалиција „Заједно“ 1.818. Спор о општинским и градским резултатима трајао је и после другог круга.",
    details:
      "Народна скупштина је 11. фебруара 1997. усвојила посебан закон којим су признати резултати у градовима и општинама наведеним у извештају ОЕБС-а. Табела РЗС обухвата 7.574 одборника општинских скупштина у целој републици.",
    totalSeats: 7574,
    resultScope: "Општинске скупштине обухваћене табелом РЗС",
    resultNameLabel: "Странка или група",
    resultCoverage: "all",
    results: [
      { name: "Социјалистичка партија Србије", seats: 3874 },
      { name: "Коалиција „Заједно“", seats: 1818 },
      { name: "Групе грађана", seats: 470 },
      { name: "Југословенска левица", seats: 458 },
      { name: "Српска радикална странка", seats: 305 },
      { name: "Листа за Санџак", seats: 106 },
      { name: "Савез војвођанских Мађара", seats: 99 },
      { name: "СПС и ЈУЛ", seats: 79 },
      { name: "Демократска странка Србије", seats: 63 },
      { name: "Остали", seats: 302 },
    ],
  },
  {
    ...local(1992, "20. децембар", [rzsDates, historicalCouncils], "-decembar"),
    outcome:
      "Бирачи су истог дана гласали за локалне скупштине, Народну скупштину и председника Србије, као и за савезно Веће грађана.",
    details:
      "У историјској табели за 1992. РЗС бележи 7.280 одборника општинских скупштина. СПС-у је припало 4.327 места, а ДЕПОС-у 794. Табела наводи годину избора без поделе мандата по датуму гласања.",
  },
  {
    ...local(1992, "31. мај", [rzsDates], "-maj"),
    outcome:
      "Одборници су бирани истог дана кад и посланици прве Савезне скупштине СР Југославије. У Војводини се гласало и за покрајинску скупштину.",
  },
];
