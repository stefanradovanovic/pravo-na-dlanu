import type { Election } from "../../src/lib/elections-types";

type ProvincialCycle = Omit<
  Election,
  "id" | "kind" | "level" | "title" | "sources"
> & {
  source: string;
  additionalSources?: Election["sources"];
  suffix?: string;
};

function provincial({
  source,
  additionalSources = [],
  suffix = "",
  ...cycle
}: ProvincialCycle): Election {
  return {
    ...cycle,
    id: `vojvodina-${cycle.year}${suffix}`,
    kind: "provincial",
    level: "provincial",
    title: "Избори за Скупштину АП Војводине",
    sources: [
      {
        title: "Покрајинска изборна комисија · Извештај о изборним резултатима",
        href: source,
      },
      ...additionalSources,
    ],
  };
}

export const provincialElections = [
  provincial({
    year: 2023,
    dateLabel: "17. децембар",
    outcome:
      "Од 120 места, листа „Војводина не сме да стане“ добила је 66, а „Србија против насиља“ 30.",
    details:
      "Гласање је поновљено 30. децембра на пет бирачких места. Мандате је освојило шест од тринаест листа.",
    source:
      "https://pik.skupstinavojvodine.gov.rs/Strana/rezultati?izbori=2023",
    totalSeats: 120,
    resultCoverage: "all",
    shareBasis: "ballotsCast",
    participation: {
      registered: 1669791,
      attended: 985829,
      ballotsCast: 984963,
      validBallots: 954519,
    },
    results: [
      {
        name: "Александар Вучић – Војводина не сме да стане",
        votes: 466035,
        seats: 66,
      },
      {
        name: "Србија против насиља – Мариника Тепић – Михаило Бркић",
        votes: 215197,
        seats: 30,
      },
      {
        name: "Савез војвођанских Мађара",
        votes: 63721,
        seats: 9,
      },
      {
        name: "Милош Јовановић – НАДА за Војводину",
        votes: 50582,
        seats: 7,
      },
      {
        name: "Ивица Дачић – Премијер Србије",
        votes: 49775,
        seats: 7,
      },
      {
        name: "Руска странка – Срби и Руси браћа заувек",
        votes: 9907,
        seats: 1,
      },
      {
        name: "Војвођани – Бојан Костреш",
        votes: 24625,
        seats: 0,
      },
      {
        name: "Национално окупљање",
        votes: 22487,
        seats: 0,
      },
      {
        name: "Војислав Шешељ – Српска радикална странка",
        votes: 21135,
        seats: 0,
      },
      {
        name: "Добро јутро Србијо",
        votes: 14715,
        seats: 0,
      },
      {
        name: "Народна странка – Сигуран избор",
        votes: 8140,
        seats: 0,
      },
      {
        name: "Уједињени за правду",
        votes: 4979,
        seats: 0,
      },
      {
        name: "Чедомир Јовановић – Војводина мора другачије",
        votes: 3221,
        seats: 0,
      },
    ],
  }),
  provincial({
    year: 2020,
    dateLabel: "21. јун",
    outcome: "Листа „За нашу децу“ добила је 76 од 120 мандата.",
    details:
      "ПИК је обрадио резултате са свих 1.781 бирачког места. Седам од девет листа ушло је у покрајинску скупштину.",
    source: "https://pik.skupstinavojvodine.gov.rs/sadrzaj/2020Rezultati.pdf",
    totalSeats: 120,
    resultCoverage: "all",
    shareBasis: "attended",
    participation: {
      registered: 1696292,
      attended: 852972,
      ballotsCast: 852021,
      validBallots: 809459,
    },
    results: [
      {
        name: "Александар Вучић – За нашу децу",
        votes: 498495,
        seats: 76,
      },
      {
        name: "Ивица Дачић – СПС, ЈС – Драган Марковић Палма",
        votes: 90512,
        seats: 13,
      },
      {
        name: "Савез војвођанских Мађара – Иштван Пастор",
        votes: 75218,
        seats: 11,
      },
      {
        name: "Војвођански фронт – Уједињени за демократску Србију",
        votes: 41455,
        seats: 6,
      },
      {
        name: "Метла 2020",
        votes: 35479,
        seats: 5,
      },
      {
        name: "За Краљевину Србију – За српско Војводство",
        votes: 34083,
        seats: 5,
      },
      {
        name: "Војислав Шешељ – Српска радикална странка",
        votes: 26489,
        seats: 4,
      },
      {
        name: "Чедомир Јовановић – Коалиција за мир",
        votes: 4658,
        seats: 0,
      },
      {
        name: "Академик Муамер Зукорлић – Само право",
        votes: 3070,
        seats: 0,
      },
    ],
  }),
  provincial({
    year: 2016,
    dateLabel: "24. април",
    outcome: "Листа „Србија побеђује“ добила је 63 од 120 мандата.",
    details:
      "Свих 120 места расподељено је по изборним листама. На претходним изборима само је половина места бирана на тај начин.",
    source:
      "https://pik.skupstinavojvodine.gov.rs/sadrzaj/2016KonacniRezultati.pdf",
    totalSeats: 120,
    resultCoverage: "all",
    shareBasis: "attended",
    participation: {
      registered: 1729376,
      attended: 963208,
      ballotsCast: 962525,
      validBallots: 935817,
    },
    results: [
      {
        name: "Александар Вучић – Србија побеђује",
        votes: 428452,
        seats: 63,
      },
      {
        name: "Ивица Дачић – СПС, ЈС и ППС",
        votes: 85311,
        seats: 12,
      },
      {
        name: "Војислав Шешељ – Српска радикална странка",
        votes: 73742,
        seats: 10,
      },
      {
        name: "За Војводину рада и знања – Бојан Пајтић",
        votes: 69740,
        seats: 10,
      },
      {
        name: "Ненад Чанак – Лига социјалдемократа Војводине",
        votes: 61979,
        seats: 9,
      },
      {
        name: "Доста је било – Саша Радуловић",
        votes: 53317,
        seats: 7,
      },
      {
        name: "Савез војвођанских Мађара – Иштван Пастор",
        votes: 47034,
        seats: 6,
      },
      {
        name: "Мађарски покрет за аутономију – ДЗВМ",
        votes: 16452,
        seats: 2,
      },
      {
        name: "Зелена странка",
        votes: 10970,
        seats: 1,
      },
      {
        name: "Двери – Демократска странка Србије",
        votes: 31218,
        seats: 0,
      },
      {
        name: "Савез за бољу Војводину – Борис Тадић, Чедомир Јовановић",
        votes: 26800,
        seats: 0,
      },
      {
        name: "Народни покрет Динара–Дрина–Дунав",
        votes: 15285,
        seats: 0,
      },
      {
        name: "Српско руски покрет – Александар Ђурђев",
        votes: 5574,
        seats: 0,
      },
      {
        name: "За слободну Србију – Заветници",
        votes: 5000,
        seats: 0,
      },
      {
        name: "Војвођанска толеранција",
        votes: 4943,
        seats: 0,
      },
    ],
  }),
  provincial({
    year: 2012,
    dateLabel: "6. и 20. мај",
    outcome:
      "У гласању за листе „Избор за бољу Војводину“ освојио је 16 мандата, а „Покренимо Војводину“ 14.",
    details:
      "У 60 изборних јединица грађани су бирали по једног посланика. Кандидати коалиције „Избор за бољу Војводину“ победили су у 42 јединице. Са 16 мандата које је коалиција добила на листи, то је било 58 од 120 места.",
    source:
      "https://pik.skupstinavojvodine.gov.rs/docs/2012izvestajUkupniRezultati.pdf",
    additionalSources: [
      {
        title: "Влада АП Војводине · Избор покрајинске владе 11. јула 2012.",
        href: "https://www.vojvodina.gov.rs/vesti/izabrana-vlada-ap-vojvodine?id=5998",
      },
    ],
    totalSeats: 60,
    resultScope: "Пропорционални део · 60 од 120 места",
    composition: {
      label: "Мандати у 60 појединачних изборних јединица",
      total: 60,
      groups: [
        { name: "Избор за бољу Војводину – Бојан Пајтић", count: 42 },
        { name: "Покренимо Војводину – Томислав Николић", count: 8 },
        { name: "Коалиција СПС – ПУПС – ЈС – СДП Србије", count: 4 },
        { name: "Савез војвођанских Мађара", count: 2 },
        { name: "Лига социјалдемократа Војводине – Ненад Чанак", count: 2 },
        { name: "СВМ – Заједно за општину Кањижа", count: 1 },
        { name: "Преокрет", count: 1 },
      ],
    },
    resultCoverage: "all",
    shareBasis: "attended",
    participation: {
      registered: 1735616,
      attended: 1011401,
      ballotsCast: 1009601,
      validBallots: 962130,
      label: "Гласање за листе",
    },
    results: [
      {
        name: "Избор за бољу Војводину – Бојан Пајтић",
        votes: 212189,
        seats: 16,
      },
      {
        name: "Покренимо Војводину – Томислав Николић",
        votes: 185311,
        seats: 14,
      },
      {
        name: "Ивица Дачић – СПС, ПУПС, ЈС и СДП Србије",
        votes: 113910,
        seats: 9,
      },
      {
        name: "Лига социјалдемократа Војводине – Ненад Чанак",
        votes: 111397,
        seats: 8,
      },
      {
        name: "Српска радикална странка – Војислав Шешељ",
        votes: 63748,
        seats: 5,
      },
      {
        name: "Савез војвођанских Мађара – Иштван Пастор",
        votes: 62275,
        seats: 4,
      },
      {
        name: "Демократска странка Србије – Војислав Коштуница",
        votes: 59931,
        seats: 4,
      },
      {
        name: "Чедомир Јовановић – Војвођански преокрет",
        votes: 48208,
        seats: 0,
      },
      {
        name: "Двери за српску Војводину",
        votes: 46169,
        seats: 0,
      },
      {
        name: "Уједињени региони Србије – Млађан Динкић",
        votes: 38965,
        seats: 0,
      },
      {
        name: "Српска демократска странка – Драган Дашић",
        votes: 6559,
        seats: 0,
      },
      {
        name: "Покрет мађарске наде – Балинт Ласло",
        votes: 5991,
        seats: 0,
      },
      {
        name: "Све заједно – Ласло Рац Сабо",
        votes: 4842,
        seats: 0,
      },
      {
        name: "Црногорска партија – Ненад Стевовић",
        votes: 2635,
        seats: 0,
      },
    ],
  }),
  provincial({
    year: 2008,
    dateLabel: "11. и 25. мај",
    outcome:
      "У пропорционалном делу листа „За европску Војводину“ освојила је 23 места, а Српска радикална странка 20.",
    details:
      "Свака од 60 изборних јединица бирала је по једног посланика. Коалиција „За европску Војводину“ освојила је 41 мандат у јединицама и 23 на листи. У Ади је комисија као предлагача изабраног посланика навела Демократску странку.",
    source:
      "https://pik.skupstinavojvodine.gov.rs/sadrzaj/2008izvestajorezultatima2008.pdf",
    totalSeats: 60,
    resultScope: "Пропорционални део · 60 од 120 места",
    composition: {
      label: "Мандати у 60 појединачних изборних јединица",
      total: 60,
      groups: [
        { name: "За европску Војводину – ДС и Г17 плус", count: 41 },
        { name: "Мађарска коалиција – Иштван Пастор", count: 4 },
        { name: "Српска радикална странка", count: 4 },
        { name: "Демократска странка", count: 1 },
        {
          name: "Социјалистичка партија Србије – Партија уједињених пензионера Србије",
          count: 1,
        },
        {
          name: "Покрет Вршачка регија – европска регија за Белу Цркву",
          count: 1,
        },
        { name: "Покрет Вршачка регија – европска регија", count: 1 },
        { name: "Демократска странка Србије – Нова Србија", count: 1 },
        { name: "Либерално-демократска партија", count: 1 },
        { name: "Група грађана Милорад Солдатовић", count: 1 },
        { name: "Ми можемо, ми хоћемо – Зоран Воркапић", count: 1 },
        { name: "За развој општине Сечањ – Караси", count: 1 },
        { name: "Демократска странка Србије", count: 1 },
        { name: "Група грађана Бранко Гајин", count: 1 },
      ],
    },
    resultCoverage: "all",
    shareBasis: "attended",
    participation: {
      registered: 1720818,
      attended: 1050165,
      ballotsCast: 1049625,
      validBallots: 1018427,
      label: "Гласање за листе",
    },
    results: [
      {
        name: "За европску Војводину – ДС, Г17 плус, Борис Тадић",
        votes: 354198,
        seats: 23,
      },
      {
        name: "Српска радикална странка – Томислав Николић",
        votes: 310599,
        seats: 20,
      },
      {
        name: "Заједно за Војводину – Ненад Чанак",
        votes: 86653,
        seats: 5,
      },
      {
        name: "Мађарска коалиција – Иштван Пастор",
        votes: 77390,
        seats: 5,
      },
      {
        name: "ДСС – Нова Србија – Војислав Коштуница",
        votes: 59248,
        seats: 4,
      },
      {
        name: "СПС – ПУПС – Душан Бајатовић",
        votes: 57093,
        seats: 3,
      },
      {
        name: "Либерално демократска партија – Чедомир Јовановић",
        votes: 45313,
        seats: 0,
      },
      {
        name: "Група грађана „Маја Гојковић“",
        votes: 20937,
        seats: 0,
      },
      {
        name: "Војводина је снага Србије – Игор Курјачки",
        votes: 6996,
        seats: 0,
      },
    ],
  }),
  provincial({
    year: 2004,
    dateLabel: "19. септембар и 3. октобар",
    outcome:
      "Међу изборним листама највише мандата освојила је Српска радикална странка, 21 од 60.",
    details:
      "Грађани су половину од 120 посланика бирали са листа, а половину појединачно. Мандати у изборним јединицама приказани су према предлагачу из коначне одлуке од 19. октобра. У Бачу је 16. октобра поновљено гласање на делу бирачких места.",
    source:
      "https://pik.skupstinavojvodine.gov.rs/Strana/rezultati2004?izbori=2004",
    additionalSources: [
      {
        title:
          "Покрајинска изборна комисија · Гласови кандидата по изборним јединицама",
        href: "https://pik.skupstinavojvodine.gov.rs/Strana/rezultati2004v?izbori=2004",
      },
    ],
    totalSeats: 60,
    resultScope: "Пропорционални део · 60 од 120 места",
    composition: {
      label: "Мандати у 60 појединачних изборних јединица",
      total: 60,
      groups: [
        { name: "Демократска странка – Борис Тадић", count: 16 },
        { name: "Српска радикална странка", count: 15 },
        { name: "Социјалистичка партија Србије", count: 4 },
        { name: "Демократска странка Србије", count: 3 },
        { name: "Демократска странка", count: 3 },
        { name: "Покрет Снага Србије", count: 3 },
        { name: "Савез војвођанских Мађара", count: 3 },
        { name: "Г17 плус", count: 2 },
        {
          name: "Знањем и срцем за успешну општину – Ирмењи Ференц Фецо",
          count: 1,
        },
        { name: "Савез војвођанских Мађара – Демократска странка", count: 1 },
        { name: "Група грађана за општину Бачки Петровац", count: 1 },
        {
          name: "Савез војвођанских Мађара и Демохришћански европски покрет",
          count: 1,
        },
        { name: "Заједно за Војводину – Ненад Чанак", count: 1 },
        { name: "Само најбоље за Инђију", count: 1 },
        {
          name: "Реформисти Војводине – Социјалдемократска партија",
          count: 1,
        },
        {
          name: "Реформисти Војводине – општински одбор Нови Бечеј",
          count: 1,
        },
        { name: "Ми можемо – ми хоћемо, Зоран Воркапић", count: 1 },
        { name: "Демократска странка војвођанских Мађара", count: 1 },
        { name: "Суботица наш град", count: 1 },
      ],
    },
    resultCoverage: "all",
    shareBasis: "attended",
    participation: {
      registered: 1659152,
      attended: 639604,
      ballotsCast: 639321,
      validBallots: 617667,
      label: "Гласање за листе",
    },
    results: [
      {
        name: "Српска радикална странка – Томислав Николић",
        votes: 187666,
        seats: 21,
      },
      {
        name: "Демократска странка – Борис Тадић",
        votes: 137797,
        seats: 15,
      },
      {
        name: "Заједно за Војводину – Ненад Чанак",
        votes: 60389,
        seats: 6,
      },
      {
        name: "Савез војвођанских Мађара – Јожеф Каса",
        votes: 54380,
        seats: 6,
      },
      {
        name: "Демократска странка Србије – Војислав Коштуница",
        votes: 43077,
        seats: 4,
      },
      {
        name: "Покрет Снага Србије – Богољуб Карић",
        votes: 42813,
        seats: 4,
      },
      {
        name: "Социјалистичка партија Србије",
        votes: 37111,
        seats: 4,
      },
      {
        name: "Г17 плус – Мирољуб Лабус",
        votes: 30985,
        seats: 0,
      },
      {
        name: "Чисте руке Војводине – Миле Исаков и Вук Драшковић",
        votes: 14666,
        seats: 0,
      },
      {
        name: "Нова Србија – Велимир Илић",
        votes: 8783,
        seats: 0,
      },
    ],
  }),
  provincial({
    year: 2000,
    dateLabel: "24. септембар и 8. октобар",
    outcome:
      "У првом кругу изабрано је 17 посланика, а у другом преосталих 103.",
    details:
      "За покрајинску скупштину кандидовало се 630 људи у 120 изборних јединица. У другом кругу гласало је 663.843 бирача (48,66% уписаних у тим јединицама).",
    source: "https://pik.skupstinavojvodine.gov.rs/sadrzaj/12000.pdf",
    totalSeats: 120,
    participation: {
      registered: 1610947,
      attended: 1207245,
      turnout: 74.94,
      label: "Први круг",
    },
  }),
  provincial({
    year: 1996,
    dateLabel: "3. и 17. новембар",
    outcome:
      "Само два посланика изабрана су у првом кругу. У преосталих 118 изборних јединица гласање је настављено у другом кругу.",
    details:
      "У првом кругу 634 кандидата надметала су се за 120 места. ПИК је објавио имена изабраних по јединицама.",
    source:
      "https://pik.skupstinavojvodine.gov.rs/sadrzaj/1novembar%201996.pdf",
    totalSeats: 120,
    participation: {
      registered: 1585936,
      attended: 1050591,
      turnout: 66.24,
      label: "Први круг",
    },
  }),
  provincial({
    year: 1992,
    dateLabel: "20. децембар",
    suffix: "-decembar",
    outcome: "На дан превремених избора попуњено је 117 од 120 места.",
    details:
      "У 120 изборних јединица потврђено је 518 кандидатура. ПИК у извештају бележи и поновљено гласање на појединим бирачким местима.",
    source:
      "https://pik.skupstinavojvodine.gov.rs/sadrzaj/1decembar%201992.pdf",
    totalSeats: 120,
    participation: {
      registered: 1570686,
      attended: 1244379,
      turnout: 79.3,
      label: "20. децембар",
    },
  }),
  provincial({
    year: 1992,
    dateLabel: "31. мај и 14. јун",
    suffix: "-maj",
    outcome: "У првом кругу изабрано је 38 посланика.",
    details:
      "За 120 посланичких места потврђене су 362 кандидатуре. Прво гласање обављено је на 2.000 бирачких места.",
    source: "https://pik.skupstinavojvodine.gov.rs/sadrzaj/1jun%201992.pdf",
    totalSeats: 120,
    participation: {
      registered: 1592663,
      attended: 1025774,
      turnout: 64.4,
      label: "Први круг",
    },
  }),
];
