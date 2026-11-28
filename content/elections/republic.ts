import type {
  Election,
  ElectionResult,
  ElectionSource,
} from "../../src/lib/elections-types";

const assemblyHistory: ElectionSource = {
  title: "Народна скупштина · Историјат после Другог светског рата",
  href: "https://www.parlament.gov.rs/narodna-skupstina-/istorijat/posle-drugog-svetskog-rata.938.html",
};
const historicalStatistics: ElectionSource = {
  title: "РЗС · Два века развоја Србије, поглавље 2",
  href: "https://publikacije.stat.gov.rs/G2008/Pdf/G20082002.pdf",
};

function oldRik(
  kind: "narodne-poslanike" | "predsednika",
  year: string,
): ElectionSource {
  return {
    title: "РИК · Изборни извештаји и документа",
    href: `https://arhiva.rik.parlament.gov.rs/arhiva-izbori-za-${kind}-${year}.php`,
  };
}

type Cycle = {
  year: number;
  dateLabel: string;
  outcome: string;
  details: string;
  results?: ElectionResult[];
  sources: ElectionSource[];
};

function assembly(cycle: Cycle): Election {
  return {
    id: `skupstina-${cycle.year}`,
    kind: "assembly",
    level: "republic",
    title: "Избори за Народну скупштину",
    comparison: "assembly",
    totalSeats: 250,
    ...cycle,
  };
}

function president(cycle: Cycle, suffix = ""): Election {
  return {
    id: `predsednik-${cycle.year}${suffix}`,
    kind: "president",
    level: "republic",
    title: "Избори за председника Републике",
    comparison: cycle.results ? "president" : undefined,
    ...cycle,
  };
}

export const republicElections: Election[] = [
  assembly({
    year: 2026,
    dateLabel: "25. октобар",
    outcome: "Студентска листа освојила је 140 од 250 мандата.",
    details:
      "На 53 бирачка места гласање је поновљено 1. новембра. РИК је усвојио укупан извештај 5. новембра, а Скупштина потврдила мандате 17. новембра. Табела приказује листе које су освојиле мандате.",
    results: [
      {
        name: "Студентска листа – Студенти побеђују",
        votes: 2354417,
        seats: 140,
      },
      {
        name: "Александар Вучић – Уједињена Србија",
        votes: 1731323,
        seats: 103,
      },
      {
        name: "Савез војвођанских Мађара – др Балинт Пастор",
        votes: 35461,
        seats: 2,
      },
      { name: "Албанска коалиција", votes: 27683, seats: 2 },
      { name: "Расим Љајић – Људски", votes: 20638, seats: 1 },
      { name: "СДА Санџака – Чувари Санџака", votes: 12596, seats: 1 },
      {
        name: "Усаме Зукорлић (СПП) Покрет за уједињење",
        votes: 12440,
        seats: 1,
      },
    ],
    sources: [
      {
        title: "РИК · Укупан извештај од 5. новембра 2026.",
        href: "https://www.rik.parlament.gov.rs/vest/822434/75-sednica-republicke-izborne-komisije.php",
      },
      {
        title: "Влада Србије · Потврђени мандати новог сазива",
        href: "https://www.srbija.gov.rs/vest/1011399",
      },
    ],
  }),
  assembly({
    year: 2023,
    dateLabel: "17. децембар",
    outcome:
      "Листа „Александар Вучић – Србија не сме да стане“ освојила је 129 од 250 мандата.",
    details:
      "После поновљеног гласања на појединим бирачким местима, РИК је усвојио укупан извештај 12. јануара 2024.",
    results: [
      {
        name: "Александар Вучић – Србија не сме да стане",
        votes: 1783701,
        seats: 129,
      },
      { name: "Србија против насиља", votes: 902450, seats: 65 },
    ],
    sources: [
      {
        title: "РИК · Укупан извештај од 12. јануара 2024.",
        href: "https://www.rik.parlament.gov.rs/vest/564488/51-sednica-republicke-izborne-komisije.php",
      },
    ],
  }),
  assembly({
    year: 2022,
    dateLabel: "3. април",
    outcome:
      "Листа „Александар Вучић – Заједно можемо све“ освојила је највише мандата, 120 од 250.",
    details:
      "Првопласирана листа имала је мање од 126 места потребних за самосталан избор Владе. Истог дана одржани су засебни председнички избори.",
    results: [
      {
        name: "Александар Вучић – Заједно можемо све",
        votes: 1635101,
        seats: 120,
      },
      { name: "Уједињени за победу Србије", seats: 38 },
      {
        name: "Коалиција око СПС-а, Јединствене Србије и Зелених Србије",
        seats: 31,
      },
    ],
    sources: [
      {
        title: "РИК · Укупан извештај о парламентарним изборима",
        href: "https://www.rik.parlament.gov.rs/vest/sr/324925/79-sednica-republicke-izborne-komisije.php",
      },
    ],
  }),
  president({
    year: 2022,
    dateLabel: "3. април",
    outcome: "Александар Вучић изабран је у првом кругу.",
    details:
      "Освојио је 58,59% гласова бирача који су гласали. Укупан извештај обухвата поновљено гласање 16. априла на 35 бирачких места.",
    results: [
      { name: "Александар Вучић", votes: 2224914, share: 58.59 },
      { name: "Здравко Понош", votes: 698538, share: 18.39 },
    ],
    sources: [
      {
        title: "РИК · Укупни резултати председничких избора",
        href: "https://www.rik.parlament.gov.rs/vest/317359/70-sednica-republicke-izborne-komisije.php",
      },
    ],
  }),
  assembly({
    year: 2020,
    dateLabel: "21. јун",
    outcome:
      "Листа „Александар Вучић – За нашу децу“ освојила је 188 од 250 мандата.",
    details:
      "РИК је усвојио укупан извештај 5. јула, после поновљеног гласања на појединим бирачким местима.",
    results: [
      {
        name: "Александар Вучић – За нашу децу",
        votes: 1953998,
        seats: 188,
        share: 60.65,
      },
      { name: "Ивица Дачић – СПС, ЈС – Драган Марковић Палма", seats: 32 },
      { name: "Александар Шапић – Победа за Србију", seats: 11 },
    ],
    sources: [
      {
        title: "РИК · Укупни резултати избора 2020.",
        href: "https://www.rik.parlament.gov.rs/vest/9434/saopstenje-za-javnost-.php",
      },
    ],
  }),
  president({
    year: 2017,
    dateLabel: "2. април",
    outcome: "Александар Вучић изабран је у првом кругу.",
    details:
      "Коначни резултати укључују гласање поновљено 11. и 17. априла на појединим бирачким местима.",
    results: [
      { name: "Александар Вучић", votes: 2012788, share: 55.08 },
      { name: "Саша Јанковић", votes: 597728, share: 16.36 },
      { name: "Лука Максимовић", votes: 344498, share: 9.43 },
    ],
    sources: [
      {
        title: "РИК · Коначни резултати, 44. седница",
        href: "https://arhiva.rik.parlament.gov.rs/arhiva-sednice-2017.php",
      },
    ],
  }),
  assembly({
    year: 2016,
    dateLabel: "24. април",
    outcome:
      "Листа „Александар Вучић – Србија побеђује“ освојила је 131 од 250 мандата.",
    details:
      "Гласање је поновљено 4. маја на појединим бирачким местима. Резултати у публикацији обухватају и то гласање.",
    results: [
      {
        name: "Александар Вучић – Србија побеђује",
        votes: 1823147,
        seats: 131,
      },
      { name: "Ивица Дачић – СПС, ЈС – Драган Марковић Палма", seats: 29 },
      { name: "Српска радикална странка", seats: 22 },
    ],
    sources: [
      {
        title: "РЗС · Коначни резултати парламентарних избора 2016.",
        href: "https://arhiva.rik.parlament.gov.rs/doc/izbori-2016/rezultati/izbori%20za%20no2016.pdf",
      },
    ],
  }),
  assembly({
    year: 2014,
    dateLabel: "16. март",
    outcome:
      "Листа „Александар Вучић – Будућност у коју верујемо“ освојила је 158 од 250 мандата.",
    details:
      "Листа је освојила већину посланичких места са 48,35% гласова бирача који су гласали.",
    results: [
      {
        name: "Александар Вучић – Будућност у коју верујемо",
        votes: 1736920,
        seats: 158,
        share: 48.35,
      },
      { name: "Листа СПС–ПУПС–ЈС", votes: 484607, seats: 44, share: 13.49 },
      {
        name: "Са Демократском странком за демократску Србију",
        votes: 216634,
        seats: 19,
        share: 6.03,
      },
    ],
    sources: [
      {
        title: "РЗС · Коначни резултати парламентарних избора 2014.",
        href: "https://arhiva.rik.parlament.gov.rs/doc/arhiva/poslanici/2014/3.%20Publikacija%20statistike%202014%20np%20rzs.pdf",
      },
    ],
  }),
  assembly({
    year: 2012,
    dateLabel: "6. мај",
    outcome:
      "Листа „Покренимо Србију – Томислав Николић“ освојила је највише мандата, 73 од 250.",
    details:
      "Изборна листа са највише места имала је мање од половине мандата. Председнички избори одржани су као засебан поступак.",
    results: [
      { name: "Покренимо Србију – Томислав Николић", votes: 940659, seats: 73 },
      { name: "Избор за бољи живот – Борис Тадић", seats: 67 },
      { name: "Листа СПС–ПУПС–ЈС", seats: 44 },
    ],
    sources: [oldRik("narodne-poslanike", "2012")],
  }),
  president({
    year: 2012,
    dateLabel: "6. и 20. мај",
    outcome: "Томислав Николић изабран је у другом кругу.",
    details:
      "У другом кругу Николић се надметао са Борисом Тадићем. Табела приказује тај круг.",
    results: [
      { name: "Томислав Николић", votes: 1552063 },
      { name: "Борис Тадић", votes: 1481952 },
    ],
    sources: [
      {
        title: "РИК · Коначни резултати другог круга",
        href: "https://arhiva.rik.parlament.gov.rs/arhiva-sednice-2012-3.php",
      },
    ],
  }),
  assembly({
    year: 2008,
    dateLabel: "11. мај",
    outcome:
      "Листа „За европску Србију – Борис Тадић“ освојила је највише мандата, 102 од 250.",
    details: "Највећа листа имала је мање од половине места у Скупштини.",
    results: [
      {
        name: "За европску Србију – Борис Тадић",
        votes: 1590200,
        seats: 102,
        share: 38.4,
      },
      { name: "Српска радикална странка", votes: 1219436, seats: 78 },
      {
        name: "Демократска странка Србије – Нова Србија",
        votes: 480987,
        seats: 30,
      },
    ],
    sources: [
      {
        title: "РИК · Коначни парламентарни резултати, јун 2008.",
        href: "https://arhiva.rik.parlament.gov.rs/arhiva-sednice-2008-6.php",
      },
    ],
  }),
  president({
    year: 2008,
    dateLabel: "20. јануар и 3. фебруар",
    outcome: "Борис Тадић изабран је у другом кругу.",
    details:
      "У другом кругу Тадић се надметао са Томиславом Николићем. Табела приказује тај круг.",
    results: [
      { name: "Борис Тадић", votes: 2304467 },
      { name: "Томислав Николић", votes: 2191152 },
    ],
    sources: [oldRik("predsednika", "2008")],
  }),
  assembly({
    year: 2007,
    dateLabel: "21. јануар",
    outcome: "Српска радикална странка освојила је највише мандата, 81 од 250.",
    details:
      "Најбројнија изборна листа није имала већину. Скупштина је у мају изабрала Владу на челу с Војиславом Коштуницом.",
    results: [
      { name: "Српска радикална странка", seats: 81 },
      { name: "Демократска странка", seats: 64 },
      { name: "ДСС – Нова Србија", seats: 47 },
    ],
    sources: [
      oldRik("narodne-poslanike", "2007"),
      {
        title: "Влада Србије · Избор Владе 15. маја 2007.",
        href: "https://www.srbija.gov.rs/vest/en/34009/new-government-elected.php",
      },
    ],
  }),
  president({
    year: 2004,
    dateLabel: "13. и 27. јун",
    outcome: "Борис Тадић изабран је у другом кругу.",
    details:
      "Тадић и Томислав Николић ушли су у други круг. Пре овог циклуса укинут је услов да на председничке изборе изађе најмање половина уписаних бирача.",
    results: [
      { name: "Борис Тадић", votes: 1681528 },
      { name: "Томислав Николић", votes: 1434068 },
    ],
    sources: [
      historicalStatistics,
      {
        title: "ОЕБС/ОДИХР · Извештај посматрачке мисије",
        href: "https://arhiva.rik.parlament.gov.rs/doc/dokumenta/ODIHR/2004%20OSCE%20predsednicki%20lat.pdf",
      },
    ],
  }),
  assembly({
    year: 2003,
    dateLabel: "28. децембар",
    outcome: "Српска радикална странка освојила је највише мандата, 82 од 250.",
    details:
      "У марту 2004. изабрана је Влада на челу с Војиславом Коштуницом. У Влади су били ДСС, Г17 плус, СПО и Нова Србија.",
    results: [
      { name: "Српска радикална странка", seats: 82 },
      { name: "Демократска странка Србије", seats: 53 },
      { name: "Демократска странка", seats: 37 },
    ],
    sources: [
      oldRik("narodne-poslanike", "2003"),
      {
        title: "ОЕБС/ОДИХР · Извештај о изборима 2004. и политички контекст",
        href: "https://arhiva.rik.parlament.gov.rs/doc/dokumenta/ODIHR/2004%20OSCE%20predsednicki%20lat.pdf",
      },
    ],
  }),
  president({
    year: 2003,
    dateLabel: "16. новембар",
    outcome: "Председник није изабран.",
    details:
      "Излазност је била испод тада прописаног прага од 50% уписаних бирача.",
    sources: [oldRik("predsednika", "2003")],
  }),
  president(
    {
      year: 2002,
      dateLabel: "8. децембар",
      outcome: "Ни у другом изборном поступку 2002. председник није изабран.",
      details:
        "На гласање је изашло мање од половине уписаних бирача. Ово је био нови поступак после неуспелог октобарског другог круга.",
      sources: [oldRik("predsednika", "20022")],
    },
    "-decembar",
  ),
  president(
    {
      year: 2002,
      dateLabel: "29. септембар и 13. октобар",
      outcome: "Други круг није довео до избора председника.",
      details:
        "У другом кругу учествовали су Војислав Коштуница и Мирољуб Лабус. Излазност је била испод тада прописаног прага.",
      sources: [oldRik("predsednika", "20021")],
    },
    "-septembar",
  ),
  assembly({
    year: 2000,
    dateLabel: "23. децембар",
    outcome:
      "Демократска опозиција Србије (ДОС) освојила је 176 од 250 мандата.",
    details:
      "Ово су избори за републичку скупштину. У јануару 2001. Скупштина је изабрала Владу на челу са Зораном Ђинђићем.",
    results: [
      { name: "Демократска опозиција Србије", seats: 176 },
      { name: "Социјалистичка партија Србије", seats: 37 },
      { name: "Српска радикална странка", seats: 23 },
      { name: "Странка српског јединства", seats: 14 },
    ],
    sources: [oldRik("narodne-poslanike", "2000"), assemblyHistory],
  }),
  president(
    {
      year: 1997,
      dateLabel: "7. и 21. децембар",
      outcome: "Милан Милутиновић изабран је у другом кругу.",
      details:
        "Ово је био посебан изборни поступак после неуспелих избора у септембру и октобру. У децембарском другом кругу Милутиновић је добио више гласова од Војислава Шешеља.",
      results: [
        { name: "Милан Милутиновић", votes: 2177462, share: 59.18 },
        { name: "Војислав Шешељ", votes: 1383781, share: 37.61 },
      ],
      sources: [oldRik("predsednika", "19972"), historicalStatistics],
    },
    "-decembar",
  ),
  president(
    {
      year: 1997,
      dateLabel: "21. септембар и 5. октобар",
      outcome: "Председник није изабран у јесењем поступку.",
      details:
        "Војислав Шешељ и Зоран Лилић ушли су у други круг. Изашло је мање од половине уписаних бирача, па је расписан нови изборни поступак.",
      sources: [oldRik("predsednika", "19971"), assemblyHistory],
    },
    "-septembar",
  ),
  assembly({
    year: 1997,
    dateLabel: "21. септембар",
    outcome:
      "Листа СПС–ЈУЛ–Нова демократија освојила је највише мандата, 110 од 250.",
    details:
      "Посланичка места распоређена су пропорционално у више изборних јединица. Истог дана почео је и засебан изборни поступак за председника Србије.",
    results: [
      { name: "СПС–ЈУЛ–Нова демократија", seats: 110 },
      { name: "Српска радикална странка", seats: 82 },
      { name: "Српски покрет обнове", seats: 45 },
    ],
    sources: [oldRik("narodne-poslanike", "1997"), assemblyHistory],
  }),
  assembly({
    year: 1993,
    dateLabel: "19. децембар",
    outcome:
      "Социјалистичка партија Србије освојила је највише мандата, 123 од 250.",
    details:
      "Гласање је на појединим местима поновљено 26. децембра и 5. јануара. Наредни сазив изабрао је Владу на челу с Мирком Марјановићем.",
    results: [
      { name: "Социјалистичка партија Србије", seats: 123 },
      { name: "ДЕПОС", seats: 45 },
      { name: "Српска радикална странка", seats: 39 },
      { name: "Демократска странка", seats: 29 },
    ],
    sources: [oldRik("narodne-poslanike", "1993"), assemblyHistory],
  }),
  assembly({
    year: 1992,
    dateLabel: "20. децембар",
    outcome:
      "Социјалистичка партија Србије освојила је највише мандата, 101 од 250.",
    details:
      "За разлику од избора 1990, мандати су расподељени пропорционално по изборним јединицама. Истог дана бирани су председник Србије и Савезно веће грађана.",
    results: [
      { name: "Социјалистичка партија Србије", seats: 101 },
      { name: "Српска радикална странка", seats: 73 },
      { name: "ДЕПОС", seats: 50 },
    ],
    sources: [oldRik("narodne-poslanike", "1992"), assemblyHistory],
  }),
  president({
    year: 1992,
    dateLabel: "20. децембар",
    outcome: "Слободан Милошевић поново је изабран за председника Србије.",
    details:
      "Милан Панић био је други по броју гласова. Истог дана одржано је засебно гласање за републичку и савезну скупштину.",
    results: [
      { name: "Слободан Милошевић", votes: 2515047 },
      { name: "Милан Панић", votes: 1516693 },
    ],
    sources: [
      {
        title: "РИК · Укупни резултати председничких избора",
        href: "https://arhiva.rik.parlament.gov.rs/doc/arhiva/predsednik/1992/4.%20-%201992%20izvestaj%20rezultati%20pr.pdf",
      },
    ],
  }),
  assembly({
    year: 1990,
    dateLabel: "9. и 23. децембар",
    outcome: "Социјалистичка партија Србије освојила је 194 од 250 мандата.",
    details:
      "У 250 изборних јединица бирао се по један посланик. Мандати су се добијали по изборним јединицама, па поређење удела места са каснијим системом тражи тај контекст.",
    results: [
      { name: "Социјалистичка партија Србије", seats: 194 },
      { name: "Српски покрет обнове", seats: 19 },
      { name: "Демократска заједница војвођанских Мађара", seats: 8 },
      { name: "Кандидати група грађана", seats: 8 },
      { name: "Демократска странка", seats: 7 },
    ],
    sources: [oldRik("narodne-poslanike", "1990"), assemblyHistory],
  }),
  president({
    year: 1990,
    dateLabel: "9. децембар",
    outcome: "Слободан Милошевић изабран је у првом кругу.",
    details:
      "Избори за председника Републике одржани су истог дана када и први круг парламентарних избора.",
    results: [
      { name: "Слободан Милошевић", votes: 3285799 },
      { name: "Вук Драшковић", votes: 824674 },
    ],
    sources: [
      {
        title: "РЗС · Коначни резултати избора 1990.",
        href: "https://publikacije.stat.gov.rs/G1991/Pdf/G19916001.pdf",
      },
    ],
  }),
];
