import type { Election, ElectionSource } from "../../src/lib/elections-types";

const assemblyHistory: ElectionSource = {
  title: "Народна скупштина · Историјат после Другог светског рата",
  href: "https://www.parlament.gov.rs/narodna-skupstina-/istorijat/posle-drugog-svetskog-rata.938.html",
};

type Cycle = Pick<
  Election,
  | "year"
  | "outcome"
  | "results"
  | "sources"
  | "participation"
  | "shareBasis"
  | "resultScope"
  | "resultCoverage"
  | "firstRound"
> & { dateLabel: string; details: string };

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

function president(
  { unfilled, ...cycle }: Cycle & { unfilled?: true },
  suffix = "",
): Election {
  return {
    id: `predsednik-${cycle.year}${suffix}`,
    kind: "president",
    level: "republic",
    title: "Избори за председника Републике",
    comparison: unfilled ? undefined : "president",
    ...cycle,
  };
}

export const republicElections: Election[] = [
  assembly({
    year: 2026,
    dateLabel: "25. октобар",
    outcome: "Студентска листа освојила је 140 од 250 мандата.",
    details:
      "Гласање је поновљено 1. новембра на 53 бирачка места. Од 18 листа, седам је добило места у Скупштини. Међу 250 изабраних посланика биле су 102 жене (40,8%). Мандати су потврђени 17. новембра.",
    resultCoverage: "all",
    shareBasis: "ballotsCast",
    participation: {
      registered: 6451292,
      attended: 4444310,
      ballotsCast: 4441636,
      validBallots: 4385065,
    },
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
        name: "Савез војвођанских Мађара – Балинт Пастор",
        votes: 35461,
        seats: 2,
      },
      { name: "Албанска коалиција", votes: 27683, seats: 2 },
      { name: "Расим Љајић – Људски", votes: 20638, seats: 1 },
      { name: "СДА Санџака – Чувари Санџака", votes: 12596, seats: 1 },
      { name: "Усаме Зукорлић – Покрет за уједињење", votes: 12440, seats: 1 },
      { name: "Ивица Дачић – Фактор стабилности!", votes: 94766, seats: 0 },
      { name: "Аутентична десница – Милош Јовановић", votes: 39503, seats: 0 },
      { name: "Богољуб Карић – Покрет снага Србије", votes: 20045, seats: 0 },
      {
        name: "Европска Србија – Мариника Тепић – Здравко Понош",
        votes: 12570,
        seats: 0,
      },
      {
        name: "Руска странка – Србија у БРИКС-у – Слободан Николић",
        votes: 6503,
        seats: 0,
      },
      {
        name: "Странка руско-српског јединства – Руси и Срби браћа заувек",
        votes: 4286,
        seats: 0,
      },
      { name: "Владимир Гајић – Алтернатива за Србију", votes: 3705, seats: 0 },
      { name: "Мајка Србија – Груда", votes: 3234, seats: 0 },
      {
        name: "Либерално зелена странка – За слободну и чистију Србију",
        votes: 2686,
        seats: 0,
      },
      { name: "Ћале ово је за тебе – Петар Ђурић", votes: 2022, seats: 0 },
      {
        name: "Бирам правду – Бирам будућност – Коалиција снага",
        votes: 1187,
        seats: 0,
      },
    ],
    sources: [
      {
        title:
          "РИК · Извештај о спроведеним изборима, кандидати и састав сазива",
        href: "https://www.rik.parlament.gov.rs/extfile/sr/files/additionalDocuments/822/686/izvestaj.pdf",
      },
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
      "Десет од 18 листа добило је мандате. Гласање је поновљено на 35 бирачких места 30. децембра и на осам места 2. јануара. РИК је усвојио укупни извештај 12. јануара 2024.",
    resultCoverage: "all",
    shareBasis: "ballotsCast",
    participation: {
      registered: 6500666,
      attended: 3820746,
      ballotsCast: 3815007,
      validBallots: 3710978,
    },
    results: [
      {
        name: "Александар Вучић – Србија не сме да стане",
        votes: 1783701,
        seats: 129,
      },
      {
        name: "Србија против насиља – Мирослав Алексић – Мариника Тепић",
        votes: 902450,
        seats: 65,
      },
      { name: "Ивица Дачић – Премијер Србије", votes: 249916, seats: 18 },
      { name: "Милош Јовановић – НАДА за Србију", votes: 191431, seats: 13 },
      {
        name: "Ми – Глас из народа – Бранимир Несторовић",
        votes: 178830,
        seats: 13,
      },
      { name: "Савез војвођанских Мађара", votes: 64747, seats: 6 },
      { name: "Усаме Зукорлић – Уједињени за правду", votes: 29066, seats: 2 },
      { name: "СДА Санџака – Сулејман Угљанин", votes: 21827, seats: 2 },
      {
        name: "Политичка борба Албанаца се наставља – Шаип Камбери",
        votes: 13501,
        seats: 1,
      },
      { name: "Руска странка – Слободан Николић", votes: 11369, seats: 1 },
      {
        name: "Милица Ђурђевић Стаменковски – Бошко Обрадовић – Национално окупљање",
        votes: 105165,
        seats: 0,
      },
      {
        name: "Војислав Шешељ – Српска радикална странка",
        votes: 55782,
        seats: 0,
      },
      {
        name: "Саша Радуловић – Борис Тадић – Ана Пејић – Добро јутро Србијо",
        votes: 45079,
        seats: 0,
      },
      { name: "Народна странка – Сигуран избор", votes: 33388, seats: 0 },
      { name: "Чедомир Јовановић – Мора другачије", votes: 9243, seats: 0 },
      {
        name: "Заједно за будућност и развој – Коалиција за мир и толеранцију",
        votes: 6786,
        seats: 0,
      },
      { name: "Србија на западу – Да се струка пита", votes: 5462, seats: 0 },
      {
        name: "Албанска демократска алтернатива – Уједињена долина",
        votes: 3235,
        seats: 0,
      },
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
      "Првопласираној листи недостајало је шест места до већине од 126 посланика. Поновљено гласање трајало је до 30. јуна. РИК је коначан извештај усвојио 5. јула.",
    resultCoverage: "all",
    shareBasis: "ballotsCast",
    participation: {
      registered: 6502307,
      attended: 3810559,
      ballotsCast: 3806050,
      validBallots: 3693328,
    },
    results: [
      {
        name: "Александар Вучић – Заједно можемо све",
        votes: 1635101,
        seats: 120,
      },
      {
        name: "Мариника Тепић – Уједињени за победу Србије",
        votes: 520469,
        seats: 38,
      },
      { name: "Ивица Дачић – Премијер Србије", votes: 435274, seats: 31 },
      { name: "Милош Јовановић – НАДА за Србију", votes: 204444, seats: 15 },
      {
        name: "Морамо – Акција – Еколошки устанак – Не давимо Београд",
        votes: 178733,
        seats: 13,
      },
      {
        name: "Бошко Обрадовић – Двери – ПОКС – Патриотски блок",
        votes: 144762,
        seats: 10,
      },
      {
        name: "Милица Ђурђевић Стаменковски – Српска странка Заветници",
        votes: 141227,
        seats: 10,
      },
      {
        name: "Савез војвођанских Мађара – Иштван Пастор",
        votes: 60313,
        seats: 5,
      },
      { name: "Муфтијин аманет – Усаме Зукорлић", votes: 35850, seats: 3 },
      { name: "Заједно за Војводину – Војвођани", votes: 24024, seats: 2 },
      { name: "СДА Санџака – Сулејман Угљанин", votes: 20553, seats: 2 },
      { name: "Коалиција Албанаца долине", votes: 10165, seats: 1 },
      {
        name: "Суверенисти – Саша Радуловић – Милан Стаматовић – Јована Стојковић",
        votes: 86362,
        seats: 0,
      },
      {
        name: "Војислав Шешељ – Српска радикална странка",
        votes: 82066,
        seats: 0,
      },
      { name: "Борис Тадић – Ајмо људи", votes: 63560, seats: 0 },
      { name: "Отете бебе – Ана Пејић", votes: 31196, seats: 0 },
      { name: "Руски мањински савез", votes: 9569, seats: 0 },
      { name: "Ромска партија – Срђан Шајн", votes: 6393, seats: 0 },
      {
        name: "Алтернатива за промене – Албанска демократска алтернатива",
        votes: 3267,
        seats: 0,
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
    resultScope: "Први круг",
    resultCoverage: "all",
    shareBasis: "ballotsCast",
    participation: {
      registered: 6502307,
      attended: 3811585,
      ballotsCast: 3797612,
      validBallots: 3707679,
    },
    results: [
      { name: "Александар Вучић", votes: 2224914 },
      { name: "Здравко Понош", votes: 698538 },
      { name: "Милош Јовановић", votes: 226137 },
      { name: "Бошко Обрадовић", votes: 165181 },
      { name: "Милица Ђурђевић Стаменковски", votes: 160553 },
      { name: "Биљана Стојковић", votes: 122378 },
      { name: "Бранка Стаменковић", votes: 77031 },
      { name: "Миша Вацић", votes: 32947 },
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
    resultCoverage: "all",
    shareBasis: "attended",
    participation: {
      registered: 6584376,
      attended: 3221908,
      ballotsCast: 3218763,
      validBallots: 3100608,
    },
    results: [
      { name: "Александар Вучић – За нашу децу", votes: 1953998, seats: 188 },
      {
        name: "Ивица Дачић – СПС, ЈС – Драган Марковић Палма",
        votes: 334333,
        seats: 32,
      },
      { name: "Александар Шапић – Победа за Србију", votes: 123393, seats: 11 },
      {
        name: "Савез војвођанских Мађара – Иштван Пастор",
        votes: 71893,
        seats: 9,
      },
      { name: "Муамер Зукорлић – Само право", votes: 32170, seats: 4 },
      {
        name: "Албанска демократска алтернатива – Уједињена долина",
        votes: 26437,
        seats: 3,
      },
      { name: "СДА Санџака – Сулејман Угљанин", votes: 24676, seats: 3 },
      { name: "За Краљевину Србију – Жика Гојковић", votes: 85888, seats: 0 },
      { name: "Суверенисти", votes: 73953, seats: 0 },
      { name: "Метла 2020", votes: 72085, seats: 0 },
      {
        name: "Војислав Шешељ – Српска радикална странка",
        votes: 65954,
        seats: 0,
      },
      {
        name: "Сергеј Трифуновић – Покрет слободних грађана",
        votes: 50765,
        seats: 0,
      },
      {
        name: "Милица Ђурђевић Стаменковски – Српска странка Заветници",
        votes: 45950,
        seats: 0,
      },
      {
        name: "Милан Стаматовић – Здраво да победи – Драган Јовановић",
        votes: 33435,
        seats: 0,
      },
      { name: "Уједињена демократска Србија", votes: 30591, seats: 0 },
      { name: "Покрет Левијатан – Живим за Србију", votes: 22691, seats: 0 },
      { name: "Група грађана 1 од 5 милиона", votes: 20265, seats: 0 },
      { name: "Чедомир Јовановић – Коалиција за мир", votes: 10158, seats: 0 },
      {
        name: "Народни блок – Велимир Илић – Момир Стојановић",
        votes: 7873,
        seats: 0,
      },
      {
        name: "Нек маске падну – Зелена странка – Нова странка",
        votes: 7805,
        seats: 0,
      },
      { name: "Руска странка – Слободан Николић", votes: 6295, seats: 0 },
    ],
    sources: [
      {
        title: "РЗС · Коначни резултати, табеле 1 и 2",
        href: "https://publikacije.stat.gov.rs/G2020/Pdf/G20206003.pdf#page=10",
      },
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
    resultScope: "Први круг",
    resultCoverage: "all",
    shareBasis: "ballotsCast",
    participation: {
      registered: 6724949,
      attended: 3655365,
      ballotsCast: 3654014,
      validBallots: 3593636,
    },
    results: [
      { name: "Александар Вучић", votes: 2012788 },
      { name: "Саша Јанковић", votes: 597728 },
      { name: "Лука Максимовић", votes: 344498 },
      { name: "Вук Јеремић", votes: 206676 },
      { name: "Војислав Шешељ", votes: 163802 },
      { name: "Бошко Обрадовић", votes: 83523 },
      { name: "Саша Радуловић", votes: 51651 },
      { name: "Милан Стаматовић", votes: 42193 },
      { name: "Ненад Чанак", votes: 41070 },
      { name: "Александар Поповић", votes: 38167 },
      { name: "Мирослав Паровић", votes: 11540 },
    ],
    sources: [
      {
        title: "РЗС · Избори за председника Републике, табеле 1 и 2",
        href: "https://arhiva.rik.parlament.gov.rs/doc/izbori-2017/dokumenta/izbori%20za%20predsednika%202017.pdf#page=10",
      },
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
    resultCoverage: "all",
    shareBasis: "attended",
    participation: {
      registered: 6739441,
      attended: 3778923,
      ballotsCast: 3775821,
      validBallots: 3667915,
    },
    results: [
      {
        name: "Александар Вучић – Србија побеђује",
        votes: 1823147,
        seats: 131,
      },
      {
        name: "Ивица Дачић – СПС, ЈС – Драган Марковић Палма",
        votes: 413770,
        seats: 29,
      },
      {
        name: "Српска радикална странка – Војислав Шешељ",
        votes: 306052,
        seats: 22,
      },
      { name: "Доста је било – Саша Радуловић", votes: 227626, seats: 16 },
      {
        name: "За праведну Србију – Демократска странка",
        votes: 227589,
        seats: 16,
      },
      {
        name: "Двери – ДСС – Санда Рашковић Ивић – Бошко Обрадовић",
        votes: 190530,
        seats: 13,
      },
      {
        name: "Борис Тадић – Чедомир Јовановић – Савез за бољу Србију",
        votes: 189564,
        seats: 13,
      },
      {
        name: "Савез војвођанских Мађара – Иштван Пастор",
        votes: 56620,
        seats: 4,
      },
      {
        name: "Муамер Зукорлић – Бошњачка демократска заједница Санџака",
        votes: 32526,
        seats: 2,
      },
      { name: "СДА Санџака – Сулејман Угљанин", votes: 30092, seats: 2 },
      { name: "Зелена странка", votes: 23890, seats: 1 },
      {
        name: "Партија за демократско деловање – Ардита Синани",
        votes: 16262,
        seats: 1,
      },
      { name: "Борко Стефановић – Србија за све нас", votes: 35710, seats: 0 },
      {
        name: "За слободну Србију – Заветници – Милица Ђурђевић",
        votes: 27690,
        seats: 0,
      },
      {
        name: "У инат – Сложно за Србију – Народни савез",
        votes: 17528,
        seats: 0,
      },
      { name: "Руска странка – Слободан Николић", votes: 13777, seats: 0 },
      { name: "За препород Србије – Слободан Комазец", votes: 13260, seats: 0 },
      {
        name: "Српско-руски покрет – Слободан Димитријевић",
        votes: 10016,
        seats: 0,
      },
      {
        name: "Дијалог – Млади са ставом – Станко Дебељаковић",
        votes: 7744,
        seats: 0,
      },
      {
        name: "Републиканска странка – Никола Сандуловић",
        votes: 4522,
        seats: 0,
      },
    ],
    sources: [
      {
        title: "РЗС · Коначни резултати избора, републичке табеле",
        href: "https://arhiva.rik.parlament.gov.rs/doc/izbori-2016/rezultati/izbori%20za%20no2016.pdf#page=10",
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
    resultCoverage: "all",
    shareBasis: "attended",
    participation: {
      registered: 6765998,
      attended: 3592375,
      ballotsCast: 3590717,
      validBallots: 3476716,
    },
    results: [
      {
        name: "Александар Вучић – Будућност у коју верујемо",
        votes: 1736920,
        seats: 158,
      },
      { name: "Ивица Дачић – СПС, ПУПС, ЈС", votes: 484607, seats: 44 },
      {
        name: "Са Демократском странком за демократску Србију",
        votes: 216634,
        seats: 19,
      },
      {
        name: "Борис Тадић – Нова демократска странка – Зелени, ЛСВ и партнери",
        votes: 204767,
        seats: 18,
      },
      {
        name: "Савез војвођанских Мађара – Иштван Пастор",
        votes: 75294,
        seats: 6,
      },
      { name: "СДА Санџака – Сулејман Угљанин", votes: 35157, seats: 3 },
      {
        name: "Партија за демократско деловање – Риза Халими",
        votes: 24301,
        seats: 2,
      },
      {
        name: "Демократска странка Србије – Војислав Коштуница",
        votes: 152436,
        seats: 0,
      },
      { name: "Двери – Бошко Обрадовић", votes: 128458, seats: 0 },
      { name: "Чедомир Јовановић – ЛДП, БДЗС, СДУ", votes: 120879, seats: 0 },
      {
        name: "Уједињени региони Србије – Млађан Динкић",
        votes: 109167,
        seats: 0,
      },
      { name: "Доста је било – Саша Радуловић", votes: 74973, seats: 0 },
      {
        name: "Српска радикална странка – Војислав Шешељ",
        votes: 72303,
        seats: 0,
      },
      { name: "Трећа Србија – За све вредне људе", votes: 16206, seats: 0 },
      { name: "Руска странка – Слободан Николић", votes: 6547, seats: 0 },
      { name: "Црногорска партија – Јосип Броз", votes: 6388, seats: 0 },
      { name: "Патриотски фронт – Борислав Пелевић", votes: 4514, seats: 0 },
      {
        name: "Листа националних заједница – Емир Елфић",
        votes: 3983,
        seats: 0,
      },
      {
        name: "Коалиција грађана свих народа и народности",
        votes: 3182,
        seats: 0,
      },
    ],
    sources: [
      {
        title: "РЗС · Коначни резултати избора, републичке табеле",
        href: "https://arhiva.rik.parlament.gov.rs/doc/arhiva/poslanici/2014/3.%20Publikacija%20statistike%202014%20np%20rzs.pdf#page=10",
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
    resultCoverage: "all",
    shareBasis: "attended",
    participation: {
      registered: 6770013,
      attended: 3912904,
      ballotsCast: 3910312,
      validBallots: 3739317,
    },
    results: [
      { name: "Покренимо Србију – Томислав Николић", votes: 940659, seats: 73 },
      { name: "Избор за бољи живот – Борис Тадић", votes: 863294, seats: 67 },
      { name: "Ивица Дачић – СПС, ПУПС, ЈС", votes: 567689, seats: 44 },
      {
        name: "Демократска странка Србије – Војислав Коштуница",
        votes: 273532,
        seats: 21,
      },
      { name: "Преокрет – Чедомир Јовановић", votes: 255546, seats: 19 },
      {
        name: "Уједињени региони Србије – Млађан Динкић",
        votes: 215666,
        seats: 16,
      },
      {
        name: "Савез војвођанских Мађара – Иштван Пастор",
        votes: 68323,
        seats: 5,
      },
      {
        name: "Странка демократске акције Санџака – Сулејман Угљанин",
        votes: 27708,
        seats: 2,
      },
      { name: "Све заједно – Емир Елфић", votes: 24993, seats: 1 },
      { name: "Ниједан од понуђених одговора", votes: 22905, seats: 1 },
      { name: "Коалиција Албанаца Прешевске долине", votes: 13384, seats: 1 },
      {
        name: "Српска радикална странка – Војислав Шешељ",
        votes: 180558,
        seats: 0,
      },
      { name: "Двери за живот Србије", votes: 169590, seats: 0 },
      { name: "Покрет радника и сељака", votes: 57199, seats: 0 },
      { name: "Комунистичка партија – Јосип Броз", votes: 28977, seats: 0 },
      {
        name: "Социјалдемократски савез – Небојша Лековић",
        votes: 16572,
        seats: 0,
      },
      { name: "Реформистичка странка – Милан Вишњић", votes: 8867, seats: 0 },
      { name: "Црногорска партија – Ненад Стевовић", votes: 3855, seats: 0 },
    ],
    sources: [
      {
        title: "РЗС · Коначни резултати избора, републичке табеле",
        href: "https://arhiva.rik.parlament.gov.rs/doc/arhiva/poslanici/2012/3.%202012%20np%20rzs.pdf#page=10",
      },
    ],
  }),
  president({
    year: 2012,
    dateLabel: "6. и 20. мај",
    outcome: "Томислав Николић изабран је у другом кругу.",
    details:
      "Борис Тадић је водио после првог круга. Две недеље касније Томислав Николић освојио је 70.111 гласова више од Тадића.",
    resultScope: "Други круг",
    resultCoverage: "all",
    shareBasis: "ballotsCast",
    participation: {
      registered: 6771479,
      attended: 3133682,
      ballotsCast: 3132679,
      validBallots: 3034015,
    },
    results: [
      { name: "Томислав Николић", votes: 1552063 },
      { name: "Борис Тадић", votes: 1481952 },
    ],
    firstRound: {
      resultCoverage: "all",
      shareBasis: "ballotsCast",
      participation: {
        registered: 6770013,
        attended: 3911136,
        ballotsCast: 3908652,
        validBallots: 3733992,
      },
      results: [
        { name: "Борис Тадић", votes: 989454 },
        { name: "Томислав Николић", votes: 979216 },
        { name: "Ивица Дачић", votes: 556013 },
        { name: "Војислав Коштуница", votes: 290861 },
        { name: "Зоран Станковић", votes: 257054 },
        { name: "Чедомир Јовановић", votes: 196668 },
        { name: "Јадранка Шешељ", votes: 147793 },
        { name: "Владан Глишић", votes: 108303 },
        { name: "Иштван Пастор", votes: 63420 },
        { name: "Зоран Драгишић", votes: 60116 },
        { name: "Муамер Зукорлић", votes: 54492 },
        { name: "Даница Грујичић", votes: 30602 },
      ],
    },
    sources: [
      {
        title: "РЗС · Коначни резултати другог круга",
        href: "https://arhiva.rik.parlament.gov.rs/doc/arhiva/predsednik/2012/5.%202012%20publikacija%20rzs.compressed.pdf#page=82",
      },
      {
        title: "РЗС · Резултати првог круга",
        href: "https://arhiva.rik.parlament.gov.rs/doc/arhiva/predsednik/2012/5.%202012%20publikacija%20rzs.compressed.pdf#page=52",
      },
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
    resultCoverage: "all",
    shareBasis: "attended",
    participation: {
      registered: 6749688,
      attended: 4141176,
      ballotsCast: 4139384,
      validBallots: 4051236,
    },
    results: [
      { name: "За европску Србију – Борис Тадић", votes: 1590200, seats: 102 },
      {
        name: "Српска радикална странка – Војислав Шешељ",
        votes: 1219436,
        seats: 78,
      },
      {
        name: "Демократска странка Србије – Нова Србија – Војислав Коштуница",
        votes: 480987,
        seats: 30,
      },
      {
        name: "Социјалистичка партија Србије – ПУПС – Јединствена Србија",
        votes: 313896,
        seats: 20,
      },
      {
        name: "Либерално демократска партија – Чедомир Јовановић",
        votes: 216902,
        seats: 13,
      },
      { name: "Мађарска коалиција – Иштван Пастор", votes: 74874, seats: 4 },
      {
        name: "Бошњачка листа за европски Санџак – Сулејман Угљанин",
        votes: 38148,
        seats: 2,
      },
      { name: "Коалиција Албанаца Прешевске долине", votes: 16801, seats: 1 },
      { name: "Покрет снага Србије – Богољуб Карић", votes: 22250, seats: 0 },
      { name: "Да се село пита – Маријан Ристичевић", votes: 12001, seats: 0 },
      {
        name: "Реформистичка странка – Александар Вишњић",
        votes: 10563,
        seats: 0,
      },
      { name: "Ромска партија – Срђан Шајн", votes: 9103, seats: 0 },
      { name: "Покрет Моја Србија – Бранислав Лечић", votes: 8879, seats: 0 },
      {
        name: "Уједињени Власи Србије – Предраг Балашевић",
        votes: 6956,
        seats: 0,
      },
      { name: "Грађанска иницијатива Горанаца", votes: 5453, seats: 0 },
      { name: "Роми за Рома – Милош Паунковић", votes: 5115, seats: 0 },
      { name: "Унија Рома Србије – Рајко Ђурић", votes: 4732, seats: 0 },
      { name: "Војвођанска партија – Игор Курјачки", votes: 4208, seats: 0 },
      {
        name: "Народни покрет за Србију – Милан Парошки",
        votes: 3795,
        seats: 0,
      },
      { name: "Црногорска партија – Ненад Стевовић", votes: 2923, seats: 0 },
      { name: "Савез бачких Буњеваца – Мирко Бајић", votes: 2023, seats: 0 },
      {
        name: "Патриотска странка дијаспоре – Зоран Милинковић",
        votes: 1991,
        seats: 0,
      },
    ],
    sources: [
      {
        title: "РЗС · Коначни резултати избора, републичке табеле",
        href: "https://arhiva.rik.parlament.gov.rs/doc/arhiva/poslanici/2008/3.%20publikacija%202008%20np%20rzs.pdf#page=9",
      },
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
      "У првом кругу Томислав Николић добио је 39,99% гласова, а Борис Тадић 35,39%. У другом кругу Тадић је преокренуо редослед и победио са 107.312 гласова разлике. РЗС бележи да је у првом кругу било девет више важећих листића него гласова за кандидате због података у записнику једног бирачког места у Смедеревској Паланци.",
    resultScope: "Други круг",
    resultCoverage: "all",
    shareBasis: "ballotsCast",
    participation: {
      registered: 6723762,
      attended: 4581270,
      ballotsCast: 4580428,
      validBallots: 4501622,
    },
    results: [
      { name: "Борис Тадић", votes: 2304467 },
      { name: "Томислав Николић", votes: 2197155 },
    ],
    firstRound: {
      resultCoverage: "all",
      shareBasis: "ballotsCast",
      participation: {
        registered: 6708697,
        attended: 4117870,
        ballotsCast: 4116844,
        validBallots: 4038382,
      },
      results: [
        { name: "Томислав Николић", votes: 1646172 },
        { name: "Борис Тадић", votes: 1457030 },
        { name: "Велимир Илић", votes: 305828 },
        { name: "Милутин Мркоњић", votes: 245889 },
        { name: "Чедомир Јовановић", votes: 219689 },
        { name: "Иштван Пастор", votes: 93039 },
        { name: "Миланка Карић", votes: 40332 },
        { name: "Маријан Ристичевић", votes: 18500 },
        { name: "Југослав Добричанин", votes: 11894 },
      ],
    },
    sources: [
      {
        title: "РЗС · Коначни резултати другог круга",
        href: "https://arhiva.rik.parlament.gov.rs/doc/arhiva/predsednik/2008/5.%202008%20publikacija%20rzs.compressed.pdf#page=63",
      },
      {
        title: "РЗС · Резултати првог круга",
        href: "https://arhiva.rik.parlament.gov.rs/doc/arhiva/predsednik/2008/5.%202008%20publikacija%20rzs.compressed.pdf#page=11",
      },
    ],
  }),
  assembly({
    year: 2007,
    dateLabel: "21. јануар",
    outcome: "Српска радикална странка освојила је највише мандата, 81 од 250.",
    details:
      "Најбројнија изборна листа није имала већину. Скупштина је у мају изабрала Владу на челу с Војиславом Коштуницом.",
    resultCoverage: "all",
    shareBasis: "attended",
    participation: {
      registered: 6653851,
      attended: 4033586,
      ballotsCast: 4032800,
      validBallots: 3967335,
    },
    results: [
      {
        name: "Српска радикална странка – Војислав Шешељ",
        votes: 1153453,
        seats: 81,
      },
      { name: "Демократска странка – Борис Тадић", votes: 915854, seats: 64 },
      {
        name: "ДСС – Нова Србија – Војислав Коштуница",
        votes: 667615,
        seats: 47,
      },
      { name: "Г17 плус – Млађан Динкић", votes: 275041, seats: 19 },
      { name: "Социјалистичка партија Србије", votes: 227580, seats: 16 },
      {
        name: "ЛДП – ГСС – СДУ – ЛСВ – Чедомир Јовановић",
        votes: 214262,
        seats: 15,
      },
      {
        name: "Савез војвођанских Мађара – Јожеф Каса",
        votes: 52510,
        seats: 3,
      },
      { name: "Листа за Санџак – Сулејман Угљанин", votes: 33823, seats: 2 },
      { name: "Унија Рома Србије – Рајко Ђурић", votes: 17128, seats: 1 },
      { name: "Коалиција Албанаца Прешевске долине", votes: 16973, seats: 1 },
      { name: "Ромска партија – Срђан Шајн", votes: 14631, seats: 1 },
      { name: "Српски покрет обнове – Вук Драшковић", votes: 134147, seats: 0 },
      {
        name: "ПУПС – Јован Кркобабић и СДП – Небојша Човић",
        votes: 125342,
        seats: 0,
      },
      { name: "Покрет снага Србије – Богољуб Карић", votes: 70727, seats: 0 },
      { name: "Бранко Павловић – Зато што мора боље", votes: 15722, seats: 0 },
      {
        name: "Мађарска слога – Андраш Агоштон – Пал Шандор",
        votes: 12940,
        seats: 0,
      },
      { name: "Војвођанске партије – Игор Курјачки", votes: 7359, seats: 0 },
      {
        name: "Демократска заједница Србије – Обрен Јоксимовић",
        votes: 5438,
        seats: 0,
      },
      { name: "Социјалдемократија – Ненад Вукасовић", votes: 4909, seats: 0 },
      {
        name: "Реформистичка странка – Александар Вишњић",
        votes: 1881,
        seats: 0,
      },
    ],
    sources: [
      {
        title: "РЗС · Коначни резултати избора, републичке табеле",
        href: "https://arhiva.rik.parlament.gov.rs/doc/arhiva/poslanici/2007/4.%20publikacija%202007%20np%20rzs.pdf#page=9",
      },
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
      "Први круг завршен је вођством Томислава Николића (30,60%) испред Бориса Тадића (27,37%). У другом кругу Тадић је освојио 247.460 гласова више. Услов излазности од 50% био је укинут пре овог циклуса.",
    resultScope: "Други круг",
    resultCoverage: "all",
    shareBasis: "ballotsCast",
    participation: {
      registered: 6532940,
      attended: 3159194,
      ballotsCast: 3158571,
      validBallots: 3115596,
    },
    results: [
      { name: "Борис Тадић", votes: 1681528 },
      { name: "Томислав Николић", votes: 1434068 },
    ],
    firstRound: {
      resultCoverage: "all",
      shareBasis: "ballotsCast",
      participation: {
        registered: 6532263,
        attended: 3119789,
        ballotsCast: 3119087,
        validBallots: 3081040,
      },
      results: [
        { name: "Томислав Николић", votes: 954339 },
        { name: "Борис Тадић", votes: 853584 },
        { name: "Богољуб Карић", votes: 568691 },
        { name: "Драган Маршићанин", votes: 414971 },
        { name: "Ивица Дачић", votes: 125952 },
        { name: "Јелисавета Карађорђевић", votes: 62737 },
        { name: "Милован Дрецун", votes: 16907 },
        { name: "Владан Батић", votes: 16795 },
        { name: "Борислав Пелевић", votes: 14317 },
        { name: "Бранислав Бане Ивковић", votes: 13980 },
        { name: "Љиљана Аранђеловић", votes: 11796 },
        { name: "Маријан Ристичевић", votes: 10198 },
        { name: "Драган Ђорђевић", votes: 5785 },
        { name: "Мирко Јовић", votes: 5546 },
        { name: "Зоран Милинковић", votes: 5442 },
      ],
    },
    sources: [
      {
        title: "РЗС · Коначни резултати другог круга",
        href: "https://arhiva.rik.parlament.gov.rs/doc/arhiva/predsednik/2004/5.%202004%20publikacija%20rzs.compressed.pdf#page=111",
      },
      {
        title: "РЗС · Резултати првог круга",
        href: "https://arhiva.rik.parlament.gov.rs/doc/arhiva/predsednik/2004/5.%202004%20publikacija%20rzs.compressed.pdf#page=9",
      },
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
    resultCoverage: "all",
    shareBasis: "attended",
    participation: {
      registered: 6511450,
      attended: 3825471,
      ballotsCast: 3824557,
      validBallots: 3774802,
    },
    results: [
      {
        name: "Српска радикална странка – Војислав Шешељ",
        votes: 1056256,
        seats: 82,
      },
      {
        name: "Демократска странка Србије – Војислав Коштуница",
        votes: 678031,
        seats: 53,
      },
      { name: "Демократска странка – Борис Тадић", votes: 481249, seats: 37 },
      { name: "Г17 плус – Мирољуб Лабус", votes: 438422, seats: 34 },
      { name: "Српски покрет обнове – Нова Србија", votes: 293082, seats: 22 },
      {
        name: "Социјалистичка партија Србије – Слободан Милошевић",
        votes: 291341,
        seats: 22,
      },
      {
        name: "Заједно за толеранцију – Чанак, Каса, Љајић",
        votes: 161765,
        seats: 0,
      },
      {
        name: "Демократска алтернатива – Небојша Човић",
        votes: 84463,
        seats: 0,
      },
      {
        name: "За народно јединство – Борислав Пелевић и Маријан Ристичевић",
        votes: 68537,
        seats: 0,
      },
      { name: "Отпор", votes: 62545, seats: 0 },
      { name: "Самостална Србија – Владан Батић", votes: 45211, seats: 0 },
      {
        name: "Социјалистичка народна странка – Народни блок – Небојша Павковић",
        votes: 27596,
        seats: 0,
      },
      { name: "Либерали Србије – Душан Михајловић", votes: 22852, seats: 0 },
      { name: "Реформисти – Миодраг Миле Исаков", votes: 19464, seats: 0 },
      {
        name: "Одбрана и правда – Вук Обрадовић и Боривоје Боровић",
        votes: 18423,
        seats: 0,
      },
      {
        name: "Привредна снага Србије и дијаспора – Бранко Драгаш",
        votes: 14113,
        seats: 0,
      },
      {
        name: "Лабуристичка партија Србије – Драган Миловановић",
        votes: 4666,
        seats: 0,
      },
      { name: "Југословенска левица", votes: 3771, seats: 0 },
      { name: "Савез Срба Војводине – Душан Салатић", votes: 3015, seats: 0 },
    ],
    sources: [
      {
        title: "РЗС · Коначни резултати избора, републичке табеле",
        href: "https://arhiva.rik.parlament.gov.rs/doc/arhiva/poslanici/2003/3.%20Publikacija%202003%20np%20rzs.pdf#page=7",
      },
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
      "Томислав Николић добио је највише гласова. Гласању је приступило 38,80% уписаних бирача, па је и овај поступак завршен без избора председника.",
    unfilled: true,
    resultScope: "Гласање 16. новембра",
    resultCoverage: "all",
    shareBasis: "ballotsCast",
    participation: {
      registered: 6506505,
      attended: 2524522,
      ballotsCast: 2523889,
      validBallots: 2437711,
    },
    results: [
      { name: "Томислав Николић", votes: 1166896 },
      { name: "Драгољуб Мићуновић", votes: 893906 },
      { name: "Велимир Илић", votes: 229229 },
      { name: "Маријан Ристичевић", votes: 72105 },
      { name: "Драган С. Томић", votes: 54703 },
      { name: "Радослав Авлијаш", votes: 20872 },
    ],
    sources: [
      {
        title: "РЗС · Коначни резултати избора, републичке табеле",
        href: "https://arhiva.rik.parlament.gov.rs/doc/arhiva/predsednik/2003/cir/3.%202003%20publikacija%20rzs.compressed.pdf#page=7",
      },
    ],
  }),
  president(
    {
      year: 2002,
      dateLabel: "8. децембар",
      outcome: "Ни у другом изборном поступку 2002. председник није изабран.",
      details:
        "После неуспелог октобарског другог круга расписани су нови избори. Војислав Коштуница је добио највише гласова, али је на биралишта изашло 45,17% уписаних.",
      unfilled: true,
      resultScope: "Гласање 8. децембра",
      resultCoverage: "all",
      shareBasis: "ballotsCast",
      participation: {
        registered: 6525760,
        attended: 2947748,
        ballotsCast: 2946716,
        validBallots: 2866320,
      },
      results: [
        { name: "Војислав Коштуница", votes: 1699098 },
        { name: "Војислав Шешељ", votes: 1063296 },
        { name: "Борислав Пелевић", votes: 103926 },
      ],
      sources: [
        {
          title: "РЗС · Коначни резултати избора, републичке табеле",
          href: "https://arhiva.rik.parlament.gov.rs/doc/arhiva/predsednik/2002%20II/3.%202002%20II%20publikacija%20rzs.compressed.pdf#page=57",
        },
      ],
    },
    "-decembar",
  ),
  president(
    {
      year: 2002,
      dateLabel: "29. септембар и 13. октобар",
      outcome: "Други круг није довео до избора председника.",
      details:
        "У првом кругу изашло је 55,50% уписаних бирача. У другом је излазност пала на 45,46%, испод тадашњег прага од 50%, па су расписани нови избори.",
      unfilled: true,
      resultScope: "Други круг",
      resultCoverage: "all",
      shareBasis: "attended",
      participation: {
        registered: 6553042,
        attended: 2979254,
        ballotsCast: 2978468,
        validBallots: 2913041,
      },
      results: [
        { name: "Војислав Коштуница", votes: 1991947 },
        { name: "Мирољуб Лабус", votes: 921094 },
      ],
      firstRound: {
        resultCoverage: "all",
        shareBasis: "attended",
        participation: {
          registered: 6553042,
          attended: 3637062,
          ballotsCast: 3634498,
          validBallots: 3559964,
        },
        results: [
          { name: "Војислав Коштуница", votes: 1123420 },
          { name: "Мирољуб Лабус", votes: 995200 },
          { name: "Војислав Шешељ", votes: 845308 },
          { name: "Вук Драшковић", votes: 159959 },
          { name: "Борислав Пелевић", votes: 139047 },
          { name: "Велимир Бата Живојиновић", votes: 119052 },
          { name: "Небојша Павковић", votes: 75662 },
          { name: "Бранислав Бане Ивковић", votes: 42853 },
          { name: "Вук Обрадовић", votes: 26050 },
          { name: "Томислав Лалошевић", votes: 25133 },
          { name: "Драган Раденовић", votes: 8280 },
        ],
      },
      sources: [
        {
          title: "РЗС · Коначни резултати другог круга",
          href: "https://arhiva.rik.parlament.gov.rs/doc/arhiva/predsednik/2002%20II/3.%202002%20II%20publikacija%20rzs.compressed.pdf#page=37",
        },
        {
          title: "РЗС · Резултати првог круга",
          href: "https://arhiva.rik.parlament.gov.rs/doc/arhiva/predsednik/2002%20II/3.%202002%20II%20publikacija%20rzs.compressed.pdf#page=10",
        },
      ],
    },
    "-septembar",
  ),
  assembly({
    year: 2000,
    dateLabel: "23. децембар",
    outcome:
      "Демократска опозиција Србије (ДОС) освојила је 176 од 250 мандата.",
    details:
      "Цела Србија била је једна изборна јединица. РИК је после поновљеног гласања 10. јануара 2001. објавио коначан извештај. Нови сазив изабрао је владу Зорана Ђинђића.",
    resultCoverage: "all",
    shareBasis: "attended",
    participation: {
      registered: 6508856,
      attended: 3752170,
      ballotsCast: 3750649,
      validBallots: 3660849,
    },
    results: [
      { name: "Демократска опозиција Србије", votes: 2404758, seats: 176 },
      { name: "Социјалистичка партија Србије", votes: 516326, seats: 37 },
      { name: "Српска радикална странка", votes: 322615, seats: 23 },
      { name: "Странка српског јединства", votes: 200052, seats: 14 },
      { name: "Српски покрет обнове – Вук Драшковић", votes: 141401, seats: 0 },
      {
        name: "Демократска социјалистичка партија – Милорад Вучелић",
        votes: 31973,
        seats: 0,
      },
      {
        name: "Српска социјалдемократска партија – Зоран Лилић",
        votes: 29400,
        seats: 0,
      },
      { name: "Југословенска левица", votes: 14324, seats: 0 },
    ],
    sources: [
      {
        title: "РИК · Извештај о укупним резултатима",
        href: "https://arhiva.rik.parlament.gov.rs/doc/arhiva/poslanici/2000/2.%20izvestaj%20o%20ukupnim%20rezultatima%202000.pdf#page=1",
      },
      assemblyHistory,
    ],
  }),
  president(
    {
      year: 1997,
      dateLabel: "7. и 21. децембар",
      outcome: "Милан Милутиновић изабран је у другом кругу.",
      details:
        "После неуспелог јесењег гласања одржани су нови избори. У децембарском другом кругу излазност је прешла праг од 50%. Бројеви за оба кандидата и излазност преузети су из извештаја РИК-а од 23. децембра.",
      resultScope: "Други круг",
      resultCoverage: "all",
      shareBasis: "attended",
      participation: {
        registered: 7225860,
        attended: 3683714,
        ballotsCast: 3680995,
        validBallots: 3565676,
        turnout: 50.98,
      },
      results: [
        { name: "Милан Милутиновић", votes: 2181808 },
        { name: "Војислав Шешељ", votes: 1383868 },
      ],
      firstRound: {
        resultCoverage: "all",
        shareBasis: "attended",
        participation: {
          registered: 7226947,
          attended: 3812010,
          ballotsCast: 3810551,
          validBallots: 3733640,
        },
        results: [
          { name: "Милан Милутиновић", votes: 1665822 },
          { name: "Војислав Шешељ", votes: 1227076 },
          { name: "Вук Драшковић", votes: 587776 },
          { name: "Вук Обрадовић", votes: 115850 },
          { name: "Драгољуб Мићуновић", votes: 86583 },
          { name: "Миодраг Видојковић", votes: 29180 },
          { name: "Предраг М. Вулетић", votes: 21353 },
        ],
      },
      sources: [
        {
          title: "РИК · Коначни резултати другог круга",
          href: "https://arhiva.rik.parlament.gov.rs/doc/arhiva/predsednik/1997%20II/3.%20-%201997%20(II)%20izvestaj%20o%20ukupnim%20rezultatima%20pr.pdf#page=3",
        },
        {
          title: "РИК · Резултати првог круга",
          href: "https://arhiva.rik.parlament.gov.rs/doc/arhiva/predsednik/1997%20II/3.%20-%201997%20(II)%20izvestaj%20o%20ukupnim%20rezultatima%20pr.pdf#page=1",
        },
        {
          title: "РИК · Утврђена листа седам кандидата, 21. новембар 1997.",
          href: "https://arhiva.rik.parlament.gov.rs/doc/arhiva/predsednik/1997%20II/1.%20-%201997%20II%20lista%20kandidata.pdf",
        },
      ],
    },
    "-decembar",
  ),
  president(
    {
      year: 1997,
      dateLabel: "21. септембар и 5. октобар",
      outcome: "Председник није изабран у јесењем поступку.",
      details:
        "Зоран Лилић је водио у првом кругу. У другом кругу Војислав Шешељ имао је 42.505 гласова више, али је учествовало мање од половине уписаних бирача. Нови избори одржани су у децембру.",
      unfilled: true,
      resultScope: "Други круг",
      resultCoverage: "all",
      shareBasis: "attended",
      participation: {
        registered: 7210557,
        attended: 3531063,
        ballotsCast: 3529436,
        validBallots: 3425213,
      },
      results: [
        { name: "Војислав Шешељ", votes: 1733859 },
        { name: "Зоран Лилић", votes: 1691354 },
      ],
      firstRound: {
        resultCoverage: "all",
        shareBasis: "attended",
        participation: {
          registered: 7188544,
          attended: 4131487,
          ballotsCast: 4128889,
          validBallots: 3973029,
        },
        results: [
          { name: "Зоран Лилић", votes: 1474924 },
          { name: "Војислав Шешељ", votes: 1126940 },
          { name: "Вук Драшковић", votes: 852808 },
          { name: "Миодраг Миле Исаков", votes: 111166 },
          { name: "Вук Обрадовић", votes: 100523 },
          { name: "Небојша Човић", votes: 93133 },
          { name: "Сулејман Угљанин", votes: 68446 },
          { name: "Милисав Банковић", votes: 49158 },
          { name: "Милан Парошки", votes: 27100 },
          { name: "Миодраг Видојковић", votes: 14105 },
          { name: "Предраг Вулетић", votes: 11463 },
          { name: "Драган Ђорђевић", votes: 10684 },
          { name: "Милан Младеновић", votes: 10112 },
          { name: "Ђорђе Дрљачић", votes: 9430 },
          { name: "Бранко Чичић", votes: 7097 },
          { name: "Гвозден Сакић", votes: 3293 },
          { name: "Радомир Тукмановић", votes: 2647 },
        ],
      },
      sources: [
        {
          title: "РИК · Коначни резултати другог круга",
          href: "https://arhiva.rik.parlament.gov.rs/doc/arhiva/predsednik/1997%20I/3.%20-%201997%20(I)%20izvestaj%20o%20ukupnim%20rezultatima%20pr.pdf#page=4",
        },
        {
          title: "РИК · Резултати првог круга",
          href: "https://arhiva.rik.parlament.gov.rs/doc/arhiva/predsednik/1997%20I/3.%20-%201997%20(I)%20izvestaj%20o%20ukupnim%20rezultatima%20pr.pdf#page=1",
        },
        assemblyHistory,
      ],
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
    resultCoverage: "seated",
    shareBasis: "validBallots",
    participation: {
      registered: 7210386,
      attended: 4139080,
      ballotsCast: 4136716,
      validBallots: 3972468,
    },
    results: [
      { name: "СПС – ЈУЛ – Нова демократија", votes: 1418036, seats: 110 },
      { name: "Српска радикална странка", votes: 1162216, seats: 82 },
      { name: "Српски покрет обнове", votes: 793988, seats: 45 },
      { name: "Коалиција Војводина", votes: 112589, seats: 4 },
      { name: "Савез војвођанских Мађара", votes: 50960, seats: 4 },
      { name: "Листа за Санџак – Сулејман Угљанин", votes: 49486, seats: 3 },
      {
        name: "Демократска алтернатива – Сељачка странка Србије – Пензионерска партија Србије",
        votes: 60855,
        seats: 1,
      },
      {
        name: "Демократска коалиција Прешево – Бујановац",
        votes: 14179,
        seats: 1,
      },
    ],
    sources: [
      {
        title: "РИК · Извештај о укупним резултатима",
        href: "https://arhiva.rik.parlament.gov.rs/doc/arhiva/poslanici/1997/2.%201997%20izvestaj%20o%20ukupnim%20rezultatima%20np.pdf#page=1",
      },
      assemblyHistory,
    ],
  }),
  assembly({
    year: 1993,
    dateLabel: "19. децембар",
    outcome:
      "Социјалистичка партија Србије освојила је највише мандата, 123 од 250.",
    details:
      "Гласање је на појединим местима поновљено 26. децембра и 5. јануара. Наредни сазив изабрао је Владу на челу с Мирком Марјановићем.",
    resultCoverage: "seated",
    shareBasis: "validBallots",
    participation: {
      registered: 7010389,
      attended: 4300440,
      ballotsCast: 4297568,
      validBallots: 4125609,
    },
    results: [
      { name: "Социјалистичка партија Србије", votes: 1576287, seats: 123 },
      { name: "ДЕПОС – Уједињена опозиција", votes: 715564, seats: 45 },
      { name: "Српска радикална странка", votes: 595467, seats: 39 },
      { name: "Демократска странка", votes: 497582, seats: 29 },
      { name: "Демократска странка Србије", votes: 218056, seats: 7 },
      {
        name: "Демократска заједница војвођанских Мађара",
        votes: 112456,
        seats: 5,
      },
      {
        name: "Коалиција Партије за демократско деловање и Демократске партије Албанаца",
        votes: 29342,
        seats: 2,
      },
    ],
    sources: [
      {
        title: "РИК · Извештај о укупним резултатима",
        href: "https://arhiva.rik.parlament.gov.rs/doc/arhiva/poslanici/1993/1993%20izvestaj%20o%20ukupnim%20rezultatima%20np.pdf#page=1",
      },
      assemblyHistory,
    ],
  }),
  assembly({
    year: 1992,
    dateLabel: "20. децембар",
    outcome:
      "Социјалистичка партија Србије освојила је највише мандата, 101 од 250.",
    details:
      "За разлику од избора 1990, мандати су расподељени пропорционално по изборним јединицама. Истог дана бирани су председник Србије и Савезно веће грађана.",
    resultCoverage: "seated",
    shareBasis: "validBallots",
    participation: {
      registered: 6774995,
      attended: 4723711,
      validBallots: 4437906,
    },
    results: [
      { name: "Социјалистичка партија Србије", votes: 1359086, seats: 101 },
      { name: "Српска радикална странка", votes: 1066765, seats: 73 },
      { name: "ДЕПОС – Демократски покрет Србије", votes: 797831, seats: 50 },
      {
        name: "Демократска заједница војвођанских Мађара",
        votes: 140825,
        seats: 9,
      },
      { name: "Демократска странка", votes: 196347, seats: 6 },
      {
        name: "Група грађана – Жељко Ражнатовић Аркан",
        votes: 17352,
        seats: 5,
      },
      { name: "Сељачка странка Србије", votes: 128240, seats: 3 },
      {
        name: "Коалиција Демократске странке и Реформске демократске странке Војводине",
        votes: 71865,
        seats: 2,
      },
      {
        name: "Демократска реформска странка муслимана",
        votes: 6336,
        seats: 1,
      },
    ],
    sources: [
      {
        title: "РИК · Извештај о укупним резултатима",
        href: "https://arhiva.rik.parlament.gov.rs/doc/arhiva/poslanici/1992/1992%20izvestaj%20o%20ukupnim%20rezultatima%20np.pdf#page=1",
      },
      assemblyHistory,
    ],
  }),
  president({
    year: 1992,
    dateLabel: "20. децембар",
    outcome: "Слободан Милошевић поново је изабран за председника Србије.",
    details:
      "Милан Панић био је други по броју гласова. Истог дана одржано је засебно гласање за републичку и савезну скупштину.",
    resultScope: "Први круг",
    resultCoverage: "all",
    shareBasis: "attended",
    participation: {
      registered: 6949150,
      attended: 4457671,
      validBallots: 4377345,
    },
    results: [
      { name: "Слободан Милошевић", votes: 2515047 },
      { name: "Милан Панић", votes: 1516693 },
      { name: "Милан Парошки", votes: 147693 },
      { name: "Драган Васиљковић", votes: 87847 },
      { name: "Јездимир Васиљевић", votes: 61729 },
      { name: "Мирослав Милановић", votes: 28010 },
      { name: "Блажо Перовић", votes: 20326 },
    ],
    sources: [
      {
        title: "РИК · Извештај о укупним резултатима",
        href: "https://arhiva.rik.parlament.gov.rs/doc/arhiva/predsednik/1992/4.%20-%201992%20izvestaj%20rezultati%20pr.pdf#page=1",
      },
    ],
  }),
  assembly({
    year: 1990,
    dateLabel: "9. и 23. децембар",
    outcome: "Социјалистичка партија Србије освојила је 194 од 250 мандата.",
    details:
      "Бирао се по један посланик у 250 изборних јединица. У првом кругу изабрано је 96 посланика, а у другом још 154. Излазност у јединицама које су гласале у другом кругу била је 48,33%. Код заједничких кандидатура Републички завод за статистику приписује мандат првом предлагачу.",
    resultScope: "Мандати по првом предлагачу · оба круга",
    resultCoverage: "seated",
    participation: {
      label: "Први круг · 9. децембар",
      registered: 7036303,
      attended: 5030440,
      validBallots: 4792090,
      turnout: 71.49,
    },
    results: [
      { name: "Социјалистичка партија Србије", seats: 194 },
      { name: "Српски покрет обнове", seats: 19 },
      { name: "Демократска заједница војвођанских Мађара", seats: 8 },
      { name: "Кандидати група грађана", seats: 8 },
      { name: "Демократска странка", seats: 7 },
      { name: "Странка демократске акције", seats: 3 },
      { name: "Странка савеза сељака Србије", seats: 2 },
      { name: "Савез реформских снага Југославије за Војводину", seats: 2 },
      { name: "Странка Југословена", seats: 1 },
      { name: "Демократска реформска странка Муслимана", seats: 1 },
      { name: "Народна сељачка странка", seats: 1 },
      { name: "Српска демократска странка", seats: 1 },
      { name: "Удружење за југословенску демократску иницијативу", seats: 1 },
      { name: "Партија за демократско деловање", seats: 1 },
      { name: "Демократски савез Хрвата у Војводини", seats: 1 },
    ],
    sources: [
      {
        title: "РИК · Извештај о укупним резултатима",
        href: "https://arhiva.rik.parlament.gov.rs/doc/arhiva/poslanici/1990/1990%20izvestaj%20o%20ukupnim%20rezultatima%20np.pdf#page=2",
      },
      {
        title: "РЗС · Мандати по првом предлагачу, табела Т-5",
        href: "https://arhiva.rik.parlament.gov.rs/doc/arhiva/poslanici/1990/3.%20-%201990%20publikacija%20rzs.compressed.pdf#page=6",
      },
      assemblyHistory,
    ],
  }),
  president({
    year: 1990,
    dateLabel: "9. децембар",
    outcome: "Слободан Милошевић изабран је у првом кругу.",
    details:
      "Од 34 пријављене кандидатуре потврђене су 32. Гласало се истог дана када и у првом кругу парламентарних избора. Милошевић је освојио 65,34% гласова, а Вук Драшковић 16,40%.",
    resultScope: "Први круг",
    resultCoverage: "all",
    shareBasis: "attended",
    participation: { registered: 7033610, attended: 5029123, turnout: 71.5 },
    results: [
      { name: "Слободан Милошевић", votes: 3285799 },
      { name: "Вук Драшковић", votes: 824674 },
      { name: "Иван Ђурић", votes: 277398 },
      { name: "Сулејман Угљанин", votes: 109459 },
      { name: "Војислав Шешељ", votes: 96277 },
      { name: "Блажо Перовић", votes: 57420 },
      { name: "Слободан Митић", votes: 28978 },
      { name: "Драган Јовановић", votes: 22458 },
      { name: "Љубен-Ален Алексов", votes: 19123 },
      { name: "Љубомир Грујић", votes: 17675 },
      { name: "Милан Лазаревић", votes: 11034 },
      { name: "Тихомир Живановић", votes: 9892 },
      { name: "Јован Копривица", votes: 9677 },
      { name: "Миодраг Миле Гојковић", votes: 9262 },
      { name: "Томислав Крсмановић", votes: 8095 },
      { name: "Живан Хараван", votes: 7791 },
      { name: "Велимир Цветић", votes: 6575 },
      { name: "Милан Младеновић", votes: 6459 },
      { name: "Мирослав Веселиновић", votes: 6180 },
      { name: "Никола Баровић", votes: 5355 },
      { name: "Предраг Вулетић", votes: 5019 },
      { name: "Ратимир Војводић", votes: 4414 },
      { name: "Љиљана Ћуић", votes: 3764 },
      { name: "Милорад Радовић", votes: 3425 },
      { name: "Саша Горанци", votes: 3409 },
      { name: "Никола Шећероски", votes: 3168 },
      { name: "Чедомир Нешић", votes: 2553 },
      { name: "Слободан Ранковић", votes: 2425 },
      { name: "Радивоје Шаранац", votes: 1918 },
      { name: "Јован Стојковић", votes: 1154 },
      { name: "Миомир Тошић", votes: 904 },
      { name: "Херцен Радоњић", votes: 847 },
    ],
    sources: [
      {
        title: "РИК · Извештај о укупним резултатима",
        href: "https://arhiva.rik.parlament.gov.rs/doc/arhiva/predsednik/1990/2.%20-%201990%20izvestaj%20o%20ukupnim%20rezultatima%20pr.pdf#page=1",
      },
      {
        title: "РЗС · Коначни резултати избора 1990.",
        href: "https://publikacije.stat.gov.rs/G1991/Pdf/G19916001.pdf",
      },
    ],
  }),
];
