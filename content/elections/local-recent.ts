import type { Election } from "../../src/lib/elections-types";

type CouncilResult = Omit<
  Election,
  "kind" | "level" | "resultCoverage" | "shareBasis"
>;

function council(election: CouncilResult): Election {
  return {
    kind: "local",
    level: "local",
    resultCoverage: "all",
    shareBasis: "ballotsCast",
    ...election,
  };
}

export const recentLocalElections: Election[] = [
  council({
    id: "arandjelovac-2026",
    year: 2026,
    dateLabel: "29. март",
    title: "Избори за Скупштину општине Аранђеловац",
    outcome:
      "Листа „Аранђеловац, наша породица!“ освојила је 21 мандат, а „Студенти за Аранђеловац“ 20.",
    details:
      "На 41 бирачком месту учествовало је пет листа. Изборна комисија наводи 25.547 важећих листића, а збир објављених гласова по листама је 25.543.",
    totalSeats: 41,
    participation: {
      registered: 36841,
      attended: 25999,
      ballotsCast: 25996,
      validBallots: 25547,
    },
    results: [
      {
        name: "Александар Вучић – Аранђеловац, наша породица!",
        votes: 13030,
        seats: 21,
      },
      {
        name: "Студенти за Аранђеловац – Младост побеђује",
        votes: 11979,
        seats: 20,
      },
      {
        name: "Руска странка – За бољи Аранђеловац!",
        votes: 281,
        seats: 0,
      },
      {
        name: "Српски либерали за зелени Аранђеловац",
        votes: 151,
        seats: 0,
      },
      {
        name: "Коалиција 381 – Уједињени подржавамо младе",
        votes: 102,
        seats: 0,
      },
    ],
    sources: [
      {
        title: "Општинска изборна комисија · Укупан извештај",
        href: "https://www.rik.parlament.gov.rs/extfile/sr/files/additionalDocuments/677/948/%D0%A3%D0%BA%D1%83%D0%BF%D0%B0%D0%BD%20%D0%B8%D0%B7%D0%B2%D0%B5%D1%88%D1%82%D0%B0%D1%98%20%D0%BE%20%D1%80%D0%B5%D0%B7%D1%83%D0%BB%D1%82%D0%B0%D1%82%D0%B8%D0%BC%D0%B0%20%D0%B8%D0%B7%D0%B1%D0%BE%D1%80%D0%B0%20%D0%B7%D0%B0%20%D0%BE%D0%B4%D0%B1%D0%BE%D1%80%D0%BD%D0%B8%D0%BA%D0%B5%20%D0%A1%D0%9E%20%D0%90%D1%80%D0%B0%D0%BD%D1%92%D0%B5%D0%BB%D0%BE%D0%B2%D0%B0%D1%86%20%D0%BE%D0%B4%D1%80%D0%B6%D0%B0%D0%BD%D0%B8%D0%BC%2029.03.2026.pdf",
      },
    ],
  }),
  council({
    id: "bajina-basta-2026",
    year: 2026,
    dateLabel: "29. март",
    title: "Избори за Скупштину општине Бајина Башта",
    outcome:
      "Листа „Бајина Башта, наша породица!“ добила је 26 од 45 мандата. „Уједињени за Бајину Башту“ добили су 19.",
    details:
      "Гласало се на 52 бирачка места. Коначан резултат обухвата и поновљено гласање на једном бирачком месту 9. априла.",
    totalSeats: 45,
    participation: {
      registered: 21460,
      attended: 16068,
      ballotsCast: 16068,
      validBallots: 15715,
    },
    results: [
      {
        name: "Александар Вучић – Бајина Башта, наша породица!",
        votes: 8467,
        seats: 26,
      },
      {
        name: "Уједињени за Бајину Башту",
        votes: 6439,
        seats: 19,
      },
      {
        name: "Социјалдемократска партија Србије – Марија Милосављевић",
        votes: 357,
        seats: 0,
      },
      {
        name: "Здрава Србија – Милан Стаматовић",
        votes: 284,
        seats: 0,
      },
      {
        name: "Нестраначки покрет за Бајину Башту",
        votes: 99,
        seats: 0,
      },
      {
        name: "Изађи/избори се за Бајину Башту – Српски либерали",
        votes: 69,
        seats: 0,
      },
    ],
    sources: [
      {
        title: "Општинска изборна комисија · Укупан извештај",
        href: "https://www.rik.parlament.gov.rs/extfile/sr/files/additionalDocuments/677/951/%D0%B8%D0%B7%D0%B2%D0%B5%D1%88%D1%82%D0%B0%D1%98%20%D0%BE%D0%B1%D1%98%D0%B0%D0%B2%D0%B0.pdf",
      },
    ],
  }),
  council({
    id: "bor-2026",
    year: 2026,
    dateLabel: "29. март",
    title: "Избори за Скупштину града Бора",
    outcome:
      "Листа „Бор, наша породица!“ освојила је 19 места, „Бор, наша одговорност“ 15, а Влашка народна странка једно.",
    details:
      "На 48 бирачких места учествовало је седам листа. Влашка народна странка добила је одборника са 1.025 гласова (3,95%).",
    totalSeats: 35,
    participation: {
      registered: 38492,
      attended: 26000,
      ballotsCast: 25981,
      validBallots: 25523,
    },
    results: [
      {
        name: "Александар Вучић – Бор, наша породица!",
        votes: 12516,
        seats: 19,
      },
      {
        name: "Бор, наша одговорност",
        votes: 10331,
        seats: 15,
      },
      {
        name: "Своји на своме – др Предраг Балашевић – Влашка народна странка",
        votes: 1025,
        seats: 1,
      },
      {
        name: "Ирена Живковић – Радничка – Бор Боранима",
        votes: 600,
        seats: 0,
      },
      {
        name: "Људи у центру – Срећко Здравковић",
        votes: 423,
        seats: 0,
      },
      {
        name: "Др Милош Јовановић – др Зоран Стојковић – НАДА за Бор",
        votes: 357,
        seats: 0,
      },
      {
        name: "Борци за Бор",
        votes: 271,
        seats: 0,
      },
    ],
    sources: [
      {
        title: "Градска изборна комисија · Укупан извештај",
        href: "https://www.rik.parlament.gov.rs/extfile/sr/files/additionalDocuments/677/939/UKUPAN%20IZVE%C5%A0TAJ%20O%20REZULTATIMA%20IZBORA%20ZA%20ODBORNIKE%20SKUP%C5%A0TINE%20GRADA%20BORA.pdf",
      },
    ],
  }),
  council({
    id: "kladovo-2026",
    year: 2026,
    dateLabel: "29. март",
    title: "Избори за Скупштину општине Кладово",
    outcome:
      "Листа „Кладово, наша породица!“ освојила је 21 мандат, а „Кладово има нас“ седам.",
    details:
      "На 31 бирачком месту гласало се за три листе. Са 70,63% датих гласова, прва листа је добила три четвртине одборничких места.",
    totalSeats: 28,
    participation: {
      registered: 21085,
      attended: 11401,
      ballotsCast: 11387,
      validBallots: 11167,
    },
    results: [
      {
        name: "Александар Вучић – Кладово, наша породица!",
        votes: 8043,
        seats: 21,
      },
      {
        name: "Кладово има нас – Време је за промене!",
        votes: 2979,
        seats: 7,
      },
      {
        name: "Српски либерали за зелено Кладово",
        votes: 145,
        seats: 0,
      },
    ],
    sources: [
      {
        title: "Општинска изборна комисија · Укупан извештај",
        href: "https://www.rik.parlament.gov.rs/extfile/sr/files/additionalDocuments/677/294/01._Ukupan_izvestaj_o_rezultatima_lokalnih_izbora.pdf",
      },
    ],
  }),
  council({
    id: "knjazevac-2026",
    year: 2026,
    dateLabel: "29. март",
    title: "Избори за Скупштину општине Књажевац",
    outcome: "Листа „Књажевац, наша породица!“ освојила је 24 од 40 мандата.",
    details:
      "На бирачком месту број 8 гласање је поновљено 29. априла. У укупном извештају од 3. маја листа „Књажевац уз студенте“ добила је 13 мандата, а „Промене“ три.",
    totalSeats: 40,
    participation: {
      registered: 22262,
      attended: 15828,
      ballotsCast: 15826,
      validBallots: 15458,
    },
    results: [
      {
        name: "Александар Вучић – Књажевац, наша породица!",
        votes: 8879,
        seats: 24,
      },
      {
        name: "Књажевац уз студенте – Чиста листа – др Иван Милошевић",
        votes: 5066,
        seats: 13,
      },
      {
        name: "Промене – др Игор Милосављевић – Марко Игњатовић",
        votes: 1361,
        seats: 3,
      },
      {
        name: "Српски либерали за зелени Књажевац",
        votes: 152,
        seats: 0,
      },
    ],
    sources: [
      {
        title: "Општинска изборна комисија · Укупан извештај",
        href: "https://www.rik.parlament.gov.rs/extfile/sr/files/additionalDocuments/678/437/Ukupan%20izve%C5%A1taj.pdf",
      },
    ],
  }),
  council({
    id: "kula-2026",
    year: 2026,
    dateLabel: "29. март",
    title: "Избори за Скупштину општине Кула",
    outcome:
      "Прве две листе раздвојило је 469 гласова. „Кула, наша породица!“ освојила је 19 мандата, а „Глас младих општине Кула“ 18.",
    details:
      "На 40 бирачких места учествовало је пет листа. Општинска изборна комисија усвојила је укупан извештај 6. априла.",
    totalSeats: 37,
    participation: {
      registered: 33286,
      attended: 23839,
      ballotsCast: 23833,
      validBallots: 23406,
    },
    results: [
      {
        name: "Александар Вучић – Кула, наша породица!",
        votes: 11796,
        seats: 19,
      },
      {
        name: "Глас младих општине Кула",
        votes: 11327,
        seats: 18,
      },
      {
        name: "Млади за Кулу",
        votes: 144,
        seats: 0,
      },
      {
        name: "Српски либерали за зелену Кулу",
        votes: 74,
        seats: 0,
      },
      {
        name: "Руска лїстина – Русинска листа",
        votes: 65,
        seats: 0,
      },
    ],
    sources: [
      {
        title: "Општинска изборна комисија · Укупан извештај",
        href: "https://www.rik.parlament.gov.rs/extfile/sr/files/additionalDocuments/677/519/%D0%A3%D0%BA%D1%83%D0%BF%D0%B0%D0%BD%20%D0%B8%D0%B7%D0%B2%D0%B5%D1%88%D1%82%D0%B0%D1%98%20%D0%BE%20%D1%80%D0%B5%D0%B7%D1%83%D0%BB%D1%82%D0%B0%D1%82%D0%B8%D0%BC%D0%B0%20%D0%B3%D0%BB%D0%B0%D1%81%D0%B0%D1%9A%D0%B0%20%D0%BD%D0%B0%20%D0%B8%D0%B7%D0%B1%D0%BE%D1%80%D0%B8%D0%BC%D0%B0%20%D0%B7%D0%B0%20%D0%BE%D0%B4%D0%B1%D0%BE%D1%80%D0%BD%D0%B8%D0%BA%D0%B5%20%D0%A1%D0%9E%20%D0%9A%D1%83%D0%BB%D0%B0.pdf",
      },
    ],
  }),
  council({
    id: "lucani-2026",
    year: 2026,
    dateLabel: "29. март",
    title: "Избори за Скупштину општине Лучани",
    outcome:
      "Листа „Лучани, наша породица!“ освојила је 23 места, а „Звук правде – Заједно за студенте“ 12.",
    details:
      "На 43 бирачка места на изборе је изашло 79,02% уписаних бирача. Мандате су поделиле две од шест листа.",
    totalSeats: 35,
    participation: {
      registered: 14631,
      attended: 11562,
      ballotsCast: 11557,
      validBallots: 11342,
    },
    results: [
      {
        name: "Александар Вучић – Лучани, наша породица!",
        votes: 6972,
        seats: 23,
      },
      {
        name: "Звук правде – Заједно за студенте – Мирјана Керн",
        votes: 3803,
        seats: 12,
      },
      {
        name: "Радомир Ивановић – Саборно, а не поделе – Социјалдемократска партија Србије",
        votes: 248,
        seats: 0,
      },
      {
        name: "НАДА за Драгачево – Монархисти – Нови ДСС",
        votes: 178,
        seats: 0,
      },
      {
        name: "Заједно за Лучане",
        votes: 81,
        seats: 0,
      },
      {
        name: "Зелени фронт за студенте – Драгачево",
        votes: 60,
        seats: 0,
      },
    ],
    sources: [
      {
        title: "Општинска изборна комисија · Укупан извештај",
        href: "https://www.rik.parlament.gov.rs/extfile/sr/files/additionalDocuments/677/345/%D0%A3%D0%BA%D1%83%D0%BF%D0%B0%D0%BD%20%D0%B8%D0%B7%D0%B2%D0%B5%D1%88%D1%82%D0%B0%D1%98%20%D0%BE%20%D1%80%D0%B5%D0%B7%D1%83%D0%BB%D1%82%D0%B0%D1%82%D0%B8%D0%BC%D0%B0%20%D0%B7%D0%B0%20%D0%BE%D0%B4%D0%B1%D0%BE%D1%80%D0%BD%D0%B8%D0%BA%D0%B5%20%D1%81%D0%BA%D1%83%D0%BF%D1%88%D1%82%D0%B8%D0%BD%D0%B5%20%D0%BE%D0%BF%D1%88%D1%82%D0%B8%D0%BD%D0%B5%20%D0%9B%D1%83%D1%87%D0%B0%D0%BD%D0%B8.pdf",
      },
    ],
  }),
  council({
    id: "majdanpek-2026",
    year: 2026,
    dateLabel: "29. март",
    title: "Избори за Скупштину општине Мајданпек",
    outcome: "Листа „Мајданпек, наша породица!“ добила је 21 од 31 мандата.",
    details:
      "На 41 бирачком месту учествовале су четири листе. Шест места припало је листи „Ну Дау“, а четири групи грађана „Ми одлучујемо!“.",
    totalSeats: 31,
    participation: {
      registered: 15411,
      attended: 9612,
      ballotsCast: 9609,
      validBallots: 9260,
    },
    results: [
      {
        name: "Александар Вучић – Мајданпек, наша породица!",
        votes: 6079,
        seats: 21,
      },
      {
        name: "Ну Дау",
        votes: 1816,
        seats: 6,
      },
      {
        name: "Ми одлучујемо! – др Дамјан Стевкић",
        votes: 1204,
        seats: 4,
      },
      {
        name: "Српски либерали за зелени Мајданпек",
        votes: 161,
        seats: 0,
      },
    ],
    sources: [
      {
        title: "Општинска изборна комисија · Укупан извештај",
        href: "https://www.rik.parlament.gov.rs/extfile/sr/files/additionalDocuments/677/501/%D0%A3%D0%BA%D1%83%D0%BF%D0%B0%D0%BD%20%D0%B8%D0%B7%D0%B2%D0%B5%D1%88%D1%82%D0%B0%D1%98%20%D0%BE%20%D1%80%D0%B5%D0%B7%D1%83%D0%BB%D1%82%D0%B0%D1%82%D0%B8%D0%BC%D0%B0%20%D0%B8%D0%B7%D0%B1%D0%BE%D1%80%D0%B0%20%D0%B7%D0%B0%20%D0%BE%D0%B4%D0%B1%D0%BE%D1%80%D0%BD%D0%B8%D0%BA%D0%B5%20%D0%A1%D0%BA%D1%83%D0%BF%D1%88%D1%82%D0%B8%D0%BD%D0%B5%20%D0%BE%D0%BF%D1%88%D1%82%D0%B8%D0%BD%D0%B5%20%D0%9C%D0%B0%D1%98%D0%B4%D0%B0%D0%BD%D0%BF%D0%B5%D0%BA.pdf",
      },
    ],
  }),
  council({
    id: "sevojno-2026",
    year: 2026,
    dateLabel: "29. март",
    title: "Избори за Скупштину градске општине Севојно",
    outcome:
      "Прве две листе добиле су по девет од 19 мандата. Преостало место припало је листи Здраве Србије.",
    details:
      "На пет бирачких места у овој градској општини Ужица листа „Севојно, наша породица!“ имала је 202 гласа више од листе „Уједињени – Севојно“.",
    totalSeats: 19,
    participation: {
      registered: 5545,
      attended: 4250,
      ballotsCast: 4250,
      validBallots: 4174,
    },
    results: [
      {
        name: "Александар Вучић – Севојно, наша породица!",
        votes: 2108,
        seats: 9,
      },
      {
        name: "Уједињени – Севојно",
        votes: 1906,
        seats: 9,
      },
      {
        name: "Милан Стаматовић – Аврам Илић председник ГО Севојно – Здрава Србија – Здраво да победи",
        votes: 131,
        seats: 1,
      },
      {
        name: "Српски либерали за зелено Севојно",
        votes: 29,
        seats: 0,
      },
    ],
    sources: [
      {
        title: "Изборна комисија градске општине · Укупан извештај",
        href: "https://www.rik.parlament.gov.rs/extfile/sr/files/additionalDocuments/677/369/UKUPAN%20IZVE%C5%A0TAJ%20O%20REZULTATIMA%20IZBORA%20ZA%20ODBORNIKE.pdf",
      },
    ],
  }),
  council({
    id: "smederevska-palanka-2026",
    year: 2026,
    dateLabel: "29. март",
    title: "Избори за Скупштину општине Смедеревска Паланка",
    outcome:
      "Листа „Смедеревска Паланка, наша породица!“ освојила је 30 од 49 места.",
    details:
      "„Млади за Паланку – Сами против свих“ добили су 15 одборника, а „Уједињени за Паланку“ четири. Гласало се на 49 бирачких места.",
    totalSeats: 49,
    participation: {
      registered: 38933,
      attended: 25095,
      ballotsCast: 25085,
      validBallots: 24455,
    },
    results: [
      {
        name: "Александар Вучић – Смедеревска Паланка, наша породица!",
        votes: 14181,
        seats: 30,
      },
      {
        name: "Млади за Паланку – Сами против свих",
        votes: 7145,
        seats: 15,
      },
      {
        name: "Уједињени за Паланку – Мирослав Алексић – Милош Паранђиловић – НАДА за Паланку",
        votes: 2214,
        seats: 4,
      },
      {
        name: "Студенти Паланке",
        votes: 443,
        seats: 0,
      },
      {
        name: "Народна листа – Зоран Милојковић",
        votes: 256,
        seats: 0,
      },
      {
        name: "Излечимо систем – да Паланка оздрави",
        votes: 216,
        seats: 0,
      },
    ],
    sources: [
      {
        title: "Општинска изборна комисија · Укупан извештај",
        href: "https://www.rik.parlament.gov.rs/extfile/sr/files/additionalDocuments/677/372/%D0%A3%D0%9A%D0%A3%D0%9F%D0%9D%D0%98%20%D0%98%D0%97%D0%92%D0%95%D0%A8%D0%A2%D0%90%D0%88%20%D0%9E%20%D0%A0%D0%95%D0%97%D0%A3%D0%9B%D0%A2%D0%90%D0%A2%D0%98%D0%9C%D0%90%20%D0%93%D0%9B%D0%90%D0%A1%D0%90%D0%8A%D0%90_0001.pdf",
      },
    ],
  }),
  council({
    id: "mionica-2025",
    year: 2025,
    dateLabel: "30. новембар",
    title: "Избори за Скупштину општине Мионица",
    outcome:
      "Листа „Најбоље за Мионицу!“ освојила је 22 од 39 мандата. „Уједињени за Мионицу“ добили су 16.",
    details:
      "Гласало се на 38 бирачких места. Преостали мандат припао је Социјалдемократској партији Србије са 294 гласа.",
    totalSeats: 39,
    participation: {
      registered: 10640,
      attended: 7981,
      ballotsCast: 7981,
      validBallots: 7828,
    },
    results: [
      {
        name: "Александар Вучић – Најбоље за Мионицу!",
        votes: 4157,
        seats: 22,
      },
      {
        name: "Уједињени за Мионицу",
        votes: 3107,
        seats: 16,
      },
      {
        name: "Социјалдемократска партија Србије – Марко Земан",
        votes: 294,
        seats: 1,
      },
      {
        name: "Образ и знање против корупције и криминала – Милан Гавриловић Ћићован",
        votes: 111,
        seats: 0,
      },
      {
        name: "За спас и обнову мионичких села – Раде Марковић – Мирко Јовић",
        votes: 94,
        seats: 0,
      },
      {
        name: "Бунт – Права Србија – Бунт – Настоящая Сербия – Душан Марковић",
        votes: 65,
        seats: 0,
      },
    ],
    sources: [
      {
        title: "Општинска изборна комисија · Укупан извештај",
        href: "https://www.rik.parlament.gov.rs/extfile/sr/files/additionalDocuments/667/751/Ukupan%20izvestaj%20o%20rezultatima%20izbora%20za%20odbornike%20SO%20Mionica%20sa%20rezultatima.pdf",
      },
    ],
  }),
  council({
    id: "negotin-2025",
    year: 2025,
    dateLabel: "30. новембар",
    title: "Избори за Скупштину општине Неготин",
    outcome:
      "Листа „Најбоље за Неготин!“ освојила је 33 мандата. „Уједињени за Неготин“ добили су преосталих 12.",
    details:
      "На 72 бирачка места учествовале су четири листе. Првопласирана листа освојила је 67,32% датих гласова и 73,33% одборничких места.",
    totalSeats: 45,
    participation: {
      registered: 35616,
      attended: 17131,
      ballotsCast: 17131,
      validBallots: 16646,
    },
    results: [
      {
        name: "Александар Вучић – Најбоље за Неготин!",
        votes: 11532,
        seats: 33,
      },
      {
        name: "Уједињени за Неготин",
        votes: 4455,
        seats: 12,
      },
      {
        name: "Српски либерали – За зелени Неготин",
        votes: 371,
        seats: 0,
      },
      {
        name: "Европа и млади „За наш Неготин“",
        votes: 288,
        seats: 0,
      },
    ],
    sources: [
      {
        title: "Општинска изборна комисија · Укупан извештај",
        href: "https://www.rik.parlament.gov.rs/extfile/sr/files/additionalDocuments/667/646/Ukupni%20rezultati%20izbora%202025.pdf",
      },
    ],
  }),
  council({
    id: "secanj-2025",
    year: 2025,
    dateLabel: "30. новембар",
    title: "Избори за Скупштину општине Сечањ",
    outcome:
      "Листа „Најбоље за Сечањ!“ освојила је 15 од 23 мандата. Седам је припало листи „Глас младих који мења Сечањ“, а један СПС-у.",
    details:
      "Гласање је поновљено 17. децембра на бирачком месту број 8. Изборна комисија је 21. децембра усвојила укупан извештај, а 29. децембра доделила мандате.",
    totalSeats: 23,
    participation: {
      registered: 10226,
      attended: 6966,
      ballotsCast: 6965,
      validBallots: 6787,
    },
    results: [
      {
        name: "Александар Вучић – Најбоље за Сечањ!",
        votes: 4103,
        seats: 15,
      },
      {
        name: "Глас младих који мења Сечањ",
        votes: 2179,
        seats: 7,
      },
      {
        name: "Ивица Дачић – Социјалистичка партија Србије – За општину свих нас",
        votes: 285,
        seats: 1,
      },
      {
        name: "Вукашин Баћина – За бољу општину Сечањ",
        votes: 111,
        seats: 0,
      },
      {
        name: "Др Војислав Шешељ – Српска радикална странка",
        votes: 109,
        seats: 0,
      },
    ],
    sources: [
      {
        title: "Општинска изборна комисија · Укупан извештај",
        href: "https://www.rik.parlament.gov.rs/extfile/sr/files/additionalDocuments/668/168/%D0%A3%D0%9A%D0%A3%D0%9F%D0%90%D0%9D%20%D0%98%D0%97%D0%92%D0%95%D0%A8%D0%A2%D0%90%D0%88%20%D0%9E%20%D0%A0%D0%95%D0%97%D0%A3%D0%9B%D0%A2%D0%90%D0%A2%D0%98%D0%9C%D0%90%20%D0%93%D0%9B%D0%90%D0%A1%D0%90%D0%8A%D0%90.pdf",
      },
      {
        title: "Општинска изборна комисија · Решење о поновном гласању",
        href: "https://secanj.ls.gov.rs/wp-content/uploads/2025/12/Resenje-o-ponavljanju-izbora.pdf",
      },
      {
        title: "Општинска изборна комисија · Додела одборничких мандата",
        href: "https://secanj.ls.gov.rs/wp-content/uploads/2025/12/Resenje-o-dodelni-odbornickih-mandata.pdf",
      },
    ],
  }),
  council({
    id: "zajecar-2025",
    year: 2025,
    dateLabel: "8. јун",
    title: "Избори за Скупштину града Зајечара",
    outcome:
      "Листа „Не дамо Србију“ освојила је 27 од 50 мандата. Листе „Промена у коју верујемо“ и „Уједињени за спас Зајечара“ добиле су 19 и четири.",
    details:
      "После избора спор се водио о потврђивању одборничких мандата. Уставни суд је 16. априла 2026. поништио две пресуде Вишег суда у Зајечару и утврдио повреду изборног права подносилаца жалбе.",
    totalSeats: 50,
    participation: {
      registered: 47353,
      attended: 30137,
      ballotsCast: 30128,
      validBallots: 29607,
    },
    results: [
      {
        name: "Не дамо Србију – Александар Вучић",
        votes: 14198,
        seats: 27,
      },
      {
        name: "Промена у коју верујемо – Угљеша Ђуричковић – Драгана Рашић",
        votes: 10312,
        seats: 19,
      },
      {
        name: "Уједињени за спас Зајечара – Миладин Крстић – Мирко Јеленковић",
        votes: 2284,
        seats: 4,
      },
      {
        name: "Ивица Дачић – Социјалистичка партија Србије – Одлучно за Зајечар",
        votes: 896,
        seats: 0,
      },
      {
        name: "Др Ненад Ристовић – Домаћински за Зајечар",
        votes: 760,
        seats: 0,
      },
      {
        name: "Ми снага народа, проф. др Бранимир Несторовић – Град Зајечар",
        votes: 591,
        seats: 0,
      },
      {
        name: "Српски либерали – Да се струка пита – Владимир Ковачевић",
        votes: 289,
        seats: 0,
      },
      {
        name: "Коалиција за источну Србију – Саша Радуловић Грљанац",
        votes: 277,
        seats: 0,
      },
    ],
    sources: [
      {
        title: "Градска изборна комисија · Укупан извештај",
        href: "https://www.rik.parlament.gov.rs/extfile/sr/files/additionalDocuments/663/518/Ukupni%20izvestaj%20o%20rezultatima%20lok.izbora%20Zajecar%20za%20RIK.pdf",
      },
      {
        title: "Уставни суд · Одлука Уж-11270/2025",
        href: "https://www.ustavni.sud.rs/ostalo/odnosi-sa-javnoscu/vesti/2026-04-16-15-15/ustavni-sud-usvojio-ustavnu-zalbu-u-predmetu",
      },
    ],
  }),
  council({
    id: "kosjeric-2025",
    year: 2025,
    dateLabel: "8. јун",
    title: "Избори за Скупштину општине Косјерић",
    outcome:
      "Листа „Не дамо Србију“ освојила је 14 мандата, а „Уједињени за Косјерић“ 13. На изборе је изашло 84,22% бирача.",
    details:
      "Резултат обухвата поновљено гласање 1. јула на једном бирачком месту. У табели 1.2 и у збиру по бирачким местима листа „Уједињени за Косјерић“ има 3.568 гласова (47,62%). На првој страни потписаног извештаја уписано је 3.598 уз исти проценат.",
    totalSeats: 27,
    participation: {
      registered: 8897,
      attended: 7493,
      ballotsCast: 7492,
      validBallots: 7374,
    },
    results: [
      {
        name: "Не дамо Србију – Александар Вучић",
        votes: 3758,
        seats: 14,
      },
      {
        name: "Уједињени за Косјерић",
        votes: 3568,
        seats: 13,
      },
      {
        name: "Руска странка – Србија у БРИКС-у! – Слободан Николић",
        votes: 48,
        seats: 0,
      },
    ],
    sources: [
      {
        title: "Општинска изборна комисија · Укупан извештај",
        href: "https://www.rik.parlament.gov.rs/extfile/sr/files/additionalDocuments/663/524/%D0%A3%D0%9A%D0%A3%D0%9F%D0%90%D0%9D%20%D0%98%D0%97%D0%92%D0%95%D0%A8%D0%A2%D0%90%D0%88%20%D0%9E%20%D0%A0%D0%95%D0%97%D0%A3%D0%9B%D0%A2%D0%90%D0%A2%D0%98%D0%9C%D0%90%20%D0%98%D0%97%D0%91%D0%9E%D0%A0%D0%90%20%D0%97%D0%90%20%D0%9E%D0%94%D0%91%D0%9E%D0%A0%D0%9D%D0%98%D0%9A%D0%95%20%D0%A1%D0%9A%D0%A3%D0%9F%D0%A8%D0%A2%D0%98%D0%9D%D0%95%20%D0%9E%D0%9F%D0%A8%D0%A2%D0%98%D0%9D%D0%95%20%D0%9A%D0%9E%D0%A1%D0%88%D0%95%D0%A0%D0%98%D0%8B.pdf",
      },
      {
        title:
          "Службени лист општине Косјерић · Табела 1.2 и резултати по бирачким местима",
        href: "https://www.kosjeric.rs/wp-content/uploads/2025/07/glasnik-25-25.pdf#page=2",
      },
    ],
  }),
];
