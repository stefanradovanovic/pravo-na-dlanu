import type { ElectionPortrait } from "../../src/lib/elections-types";

const commons = "https://commons.wikimedia.org/wiki/File:";
const publicDomain = { license: "Јавно власништво" };
const by40 = {
  license: "CC BY 4.0",
  licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
};
const by30 = {
  license: "CC BY 3.0",
  licenseUrl: "https://creativecommons.org/licenses/by/3.0/",
};
const bySa20 = {
  license: "CC BY-SA 2.0",
  licenseUrl: "https://creativecommons.org/licenses/by-sa/2.0/",
};
const bySa30 = {
  license: "CC BY-SA 3.0",
  licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/",
};
const bySa30rs = {
  license: "CC BY-SA 3.0 Србија",
  licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/rs/",
};

export const electionPortraits: Record<string, ElectionPortrait> = {
  "misa-anastasijevic": {
    name: "Миша Анастасијевић",
    src: "/izbori/portreti/misa-anastasijevic.webp",
    credit: "Народни музеј Србије",
    sourceUrl: `${commons}Miša_Anastasijević_Narodni_Muzej.png`,
    dateLabel: "Портрет из шездесетих година XIX века",
    ...publicDomain,
  },
  "nikola-pasic": {
    name: "Никола Пашић",
    src: "/izbori/portreti/nikola-pasic.webp",
    credit: "Из књиге „The Balkan Cockpit“ В. Крофурда Прајса",
    sourceUrl: `${commons}NikolaPasic--balkancockpitpol00pric_0191.png`,
    dateLabel: "Објављено 1914.",
    ...publicDomain,
  },
  "ljubomir-davidovic": {
    name: "Љубомир Давидовић",
    src: "/izbori/portreti/ljubomir-davidovic.webp",
    credit: "„Ратни албум 1914–1918“, уредник Андра Поповић",
    sourceUrl: `${commons}Љубомир_Давидовић.jpg`,
    dateLabel: "Објављено 1926.",
    ...publicDomain,
  },
  "milan-stojadinovic": {
    name: "Милан Стојадиновић",
    src: "/izbori/portreti/milan-stojadinovic.webp",
    credit: "Архив Југославије",
    sourceUrl: `${commons}Milan_Stojadinović.jpg`,
    ...publicDomain,
  },
  "vlatko-macek": {
    name: "Влатко Мачек",
    src: "/izbori/portreti/vlatko-macek.webp",
    credit: "Лист „Време“, Дигитална Народна библиотека Србије",
    sourceUrl: `${commons}Vladko_Maček.jpg`,
    dateLabel: "Објављено 1939.",
    ...publicDomain,
  },
  "josip-broz-tito": {
    name: "Јосип Броз Тито",
    src: "/izbori/portreti/josip-broz-tito.webp",
    credit:
      "Британски службени фотограф, Imperial War Museums (NAM 144). Изворни исечак JJ Georges.",
    sourceUrl: `${commons}Tito_1944.jpg`,
    dateLabel: "Снимљено 1944.",
    ...publicDomain,
  },
  "perka-vitorovic": {
    name: "Перка Виторовић",
    src: "/izbori/portreti/perka-vitorovic.webp",
    credit: "Музеј Југославије",
    sourceUrl: `${commons}Perka_Vitorović.jpg`,
    ...bySa30rs,
  },
  "branko-pesic": {
    name: "Бранко Пешић",
    src: "/izbori/portreti/branko-pesic.webp",
    credit: "Стеван Крагујевић",
    sourceUrl: `${commons}Stevan_Kragujevic,_Branko_Pesic,_15,_januar_1985.JPG`,
    dateLabel: "Снимљено 1985.",
    ...bySa30rs,
  },
  "slobodan-milosevic": {
    name: "Слободан Милошевић",
    src: "/izbori/portreti/slobodan-milosevic.webp",
    credit: "Стеван Крагујевић",
    sourceUrl: `${commons}Stevan_Kragujević,_Slobodan_Milošević,_portret.jpg`,
    dateLabel: "Снимљено 1988.",
    ...bySa30,
  },
  "vuk-draskovic": {
    name: "Вук Драшковић",
    src: "/izbori/portreti/vuk-draskovic.webp",
    credit: "Медија центар Београд",
    sourceUrl: `${commons}Vuk_Drašković_in_2010_(cropped).jpg`,
    dateLabel: "Снимљено 2010.",
    ...bySa30,
  },
  "vesna-pesic": {
    name: "Весна Пешић",
    src: "/izbori/portreti/vesna-pesic.webp",
    credit: "Фондација Хајнрих Бел (Heinrich Böll Stiftung)",
    sourceUrl: `${commons}Vesna_Pešić.jpg`,
    dateLabel: "Снимљено 2010.",
    ...bySa20,
  },
  "milan-milutinovic": {
    name: "Милан Милутиновић",
    src: "/izbori/portreti/milan-milutinovic.webp",
    credit:
      "Председничка библиотека Вилијама Џ. Клинтона / ЦИА. Изворни исечак Smiroje, осветљен за приказ.",
    sourceUrl: `${commons}Milan_Milutinović_(1995).jpg`,
    dateLabel: "Снимљено 1995.",
    ...publicDomain,
  },
  "vojislav-kostunica": {
    name: "Војислав Коштуница",
    src: "/izbori/portreti/vojislav-kostunica.webp",
    credit: "Christian Lambiotte / European Communities",
    sourceUrl: `${commons}Vojislav_Koštunica_in_2001_(cropped).jpg`,
    dateLabel: "Снимљено 2001.",
    ...by40,
  },
  "zoran-djindjic": {
    name: "Зоран Ђинђић",
    src: "/izbori/portreti/zoran-djindjic.webp",
    credit: "Marcel Bieri / swiss-image.ch / World Economic Forum",
    sourceUrl: `${commons}Zoran_Đinđić,_Davos.jpg`,
    dateLabel: "Давос, 2003.",
    ...bySa20,
  },
  "boris-tadic": {
    name: "Борис Тадић",
    src: "/izbori/portreti/boris-tadic.webp",
    credit: "Европска комисија / © European Union, 2026",
    sourceUrl: `${commons}Boris_Tadić_(cropped).jpg`,
    dateLabel: "Снимљено 2012.",
    ...by40,
  },
  "nenad-bogdanovic": {
    name: "Ненад Богдановић",
    src: "/izbori/portreti/nenad-bogdanovic.webp",
    credit: "Математичка гимназија у Београду",
    sourceUrl: `${commons}Matematička_gimnazija_-_Mathematical_Gymnasium_Belgrade_-_MGB_-_Anniversary_-_Belgrade_Mayor_Nenad_Bogdanović.jpg`,
    dateLabel: "Снимљено 2006.",
    ...publicDomain,
  },
  "bojan-pajtic": {
    name: "Бојан Пајтић",
    src: "/izbori/portreti/bojan-pajtic.webp",
    credit: "Pavol Frešo",
    sourceUrl: `${commons}Bojan_Pajtić_(2011).jpg`,
    dateLabel: "Снимљено 2011.",
    license: "CC BY 2.0",
    licenseUrl: "https://creativecommons.org/licenses/by/2.0/",
  },
  "tomislav-nikolic": {
    name: "Томислав Николић",
    src: "/izbori/portreti/tomislav-nikolic.webp",
    credit: "Генерални секретаријат председника Републике Србије",
    sourceUrl: `${commons}Tomislav_Nikolić,_official_portrait_(cropped).jpg`,
    dateLabel: "Службени портрет из 2012.",
    ...bySa30,
  },
  "sasa-jankovic": {
    name: "Саша Јанковић",
    src: "/izbori/portreti/sasa-jankovic.webp",
    credit: "Медија центар Београд",
    sourceUrl: `${commons}Sasa_Jankovic_Cropped.jpg`,
    dateLabel: "Снимљено 2012.",
    ...bySa30,
  },
  "aleksandar-vucic": {
    name: "Александар Вучић",
    src: "/izbori/portreti/aleksandar-vucic.webp",
    credit: "Европска комисија / © European Union, 2026",
    sourceUrl: `${commons}Aleksandar_Vučić_(2022-11-11).jpg`,
    dateLabel: "Снимљено 2022.",
    ...by40,
  },
  "zdravko-ponos": {
    name: "Здравко Понош",
    src: "/izbori/portreti/zdravko-ponos.webp",
    credit: "Јужне вести (Južne vesti)",
    sourceUrl: `${commons}Zdravko_Ponoš_2022.jpg`,
    dateLabel: "Снимљено 2022.",
    ...by30,
  },
  "marinika-tepic": {
    name: "Мариника Тепић",
    src: "/izbori/portreti/marinika-tepic.webp",
    credit: "Странка слободе и правде",
    sourceUrl: `${commons}Marinika_Tepic_2021_(cropped).jpg`,
    dateLabel: "Снимљено 2021.",
    ...bySa20,
  },
  "ilija-srdanovic": {
    name: "Илија Срдановић",
    src: "/izbori/portreti/ilija-srdanovic.webp",
    credit: "Портал Машина (Portal Mašina)",
    sourceUrl: `${commons}Ilija_Srdanović,_June_2026.png`,
    dateLabel: "Снимљено 2026.",
    ...by40,
  },
};

export const portraitsByElection: Record<
  string,
  { portrait: string; role: string }[]
> = {
  "svetoandrejska-skupstina-1858": [
    {
      portrait: "misa-anastasijevic",
      role: "Посланици су га изабрали за председника Светоандрејске скупштине.",
    },
  ],
  "kraljevina-shs-1920": [
    {
      portrait: "ljubomir-davidovic",
      role: "Председник Демократске странке, која је добила највише места у Уставотворној скупштини.",
    },
  ],
  "kraljevina-shs-1923": [
    {
      portrait: "nikola-pasic",
      role: "Председник Министарског савета Краљевине СХС у време избора.",
    },
  ],
  "kraljevina-jugoslavija-1938": [
    { portrait: "milan-stojadinovic", role: "Носилац владине листе." },
    { portrait: "vlatko-macek", role: "Носилац листе удружене опозиције." },
  ],
  "jugoslavija-ustavotvorna-1945": [
    {
      portrait: "josip-broz-tito",
      role: "Предводио је савезну листу Народног фронта.",
    },
  ],
  "sfrj-i-srbija-1963": [
    {
      portrait: "perka-vitorovic",
      role: "Председавала је Социјално-здравственим већем од 1963. до 1965. Била је прва жена на челу једног већа Скупштине Србије.",
    },
  ],
  "delegatski-izbori-1982": [
    {
      portrait: "branko-pesic",
      role: "Председник Скупштине СР Србије на почетку сазива из 1982.",
    },
  ],
  "predsednistvo-sr-srbije-1989": [
    {
      portrait: "slobodan-milosevic",
      role: "Скупштина СР Србије га је у децембру изабрала за председника Председништва.",
    },
  ],
  "predsednik-1990": [
    {
      portrait: "slobodan-milosevic",
      role: "Изабран за председника Србије у првом кругу.",
    },
    {
      portrait: "vuk-draskovic",
      role: "Други по броју гласова на председничким изборима.",
    },
  ],
  "lokalni-1996": [
    {
      portrait: "vesna-pesic",
      role: "Једна од вођа коалиције „Заједно“ на локалним изборима.",
    },
  ],
  "predsednik-1997-decembar": [
    {
      portrait: "milan-milutinovic",
      role: "Изабран за председника Србије у децембарском другом кругу.",
    },
  ],
  "predsednik-srj-2000": [
    {
      portrait: "vojislav-kostunica",
      role: "Изабран за председника СР Југославије као кандидат ДОС-а.",
    },
    {
      portrait: "slobodan-milosevic",
      role: "Дотадашњи председник СР Југославије, други по броју гласова.",
    },
  ],
  "skupstina-2000": [
    {
      portrait: "zoran-djindjic",
      role: "Новоизабрана Народна скупштина изабрала га је у јануару 2001. за председника Владе.",
    },
  ],
  "predsednik-2002-septembar": [
    {
      portrait: "vojislav-kostunica",
      role: "С Мирољубом Лабусом ушао је у други круг. Председник није изабран због недовољне излазности.",
    },
  ],
  "predsednik-2004": [
    {
      portrait: "boris-tadic",
      role: "Изабран за председника Србије у јунском другом кругу.",
    },
  ],
  "beograd-gradonacelnik-2004": [
    {
      portrait: "nenad-bogdanovic",
      role: "Београђани су га у другом кругу непосредно изабрали за градоначелника.",
    },
  ],
  "predsednik-2008": [
    { portrait: "boris-tadic", role: "Освојио је други председнички мандат." },
    {
      portrait: "tomislav-nikolic",
      role: "Противкандидат Борису Тадићу у другом кругу.",
    },
  ],
  "predsednik-2012": [
    {
      portrait: "tomislav-nikolic",
      role: "Изабран за председника Србије у другом кругу.",
    },
    {
      portrait: "boris-tadic",
      role: "Противкандидат Томиславу Николићу у другом кругу.",
    },
  ],
  "vojvodina-2012": [
    {
      portrait: "bojan-pajtic",
      role: "Скупштина АП Војводине изабрала га је у јулу за председника покрајинске владе.",
    },
  ],
  "predsednik-2017": [
    {
      portrait: "aleksandar-vucic",
      role: "Изабран за председника Србије у првом кругу.",
    },
    { portrait: "sasa-jankovic", role: "Други по броју гласова." },
  ],
  "predsednik-2022": [
    {
      portrait: "aleksandar-vucic",
      role: "Освојио је други председнички мандат у првом кругу.",
    },
    { portrait: "zdravko-ponos", role: "Други по броју гласова." },
  ],
  "skupstina-2023": [
    {
      portrait: "aleksandar-vucic",
      role: "Његово име носила је листа „Србија не сме да стане“.",
    },
    {
      portrait: "marinika-tepic",
      role: "Листа „Србија против насиља“ носила је њено име и име Мирослава Алексића.",
    },
  ],
  "skupstina-2026": [
    {
      portrait: "ilija-srdanovic",
      role: "Први кандидат на листи „Студентска листа – Студенти побеђују“.",
    },
    {
      portrait: "aleksandar-vucic",
      role: "Први кандидат на листи „Александар Вучић – Уједињена Србија“.",
    },
  ],
};
