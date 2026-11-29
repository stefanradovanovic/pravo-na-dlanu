import {
  constitutionalCourtContact,
  supremeProsecutionContact,
} from "./judicial-office-contacts";
import {
  independentProfiles,
  institutionLeadership,
} from "./independent-institutions";
import type { InstitutionSource } from "./institution-map";
import {
  caretakerGovernment,
  ministersWithoutPortfolio,
  ministryDetails,
  type MinistryDetails,
} from "./ministry-directory";
import { lawSlug } from "./registry-types";
import { normalizeSearch } from "./search";

export type InstitutionProfile = {
  id: string;
  name: string;
  indexName?: string;
  summary: string;
  duties: readonly string[];
  sources: readonly InstitutionSource[];
  keywords?: string;
  mapId?: string;
  mapLink?: InstitutionSource;
  leadership?: {
    heading: string;
    description: string;
    links: InstitutionSource[];
    sources: InstitutionSource[];
    accessedAt: string;
  };
  ministryDetails?: MinistryDetails;
  contact?: {
    title?: string;
    details: InstitutionContact;
    directory?: InstitutionSource;
  };
};

export type InstitutionContact = {
  addresses: string[];
  phone?: { label?: string; number: string };
  email?: { label: string; address: string };
  source: string;
};

type InstitutionSection = {
  id: string;
  title: string;
  description: string;
  source?: InstitutionSource;
  profiles: readonly InstitutionProfile[];
};

export type InstitutionGroup = InstitutionSection & {
  note?: { text: string; source: InstitutionSource; accessedAt: string };
  subsection?: InstitutionSection;
};

function articleSource(
  title: string,
  article: string | number,
): InstitutionSource {
  return {
    title: `${title}, члан ${article}${typeof article === "number" ? "." : ""}`,
    href: `/propisi/${lawSlug(title)}#clan-${normalizeSearch(String(article))}`,
  };
}

const constitution = (article: number) =>
  articleSource("Устав Републике Србије", article);
const ministryLaw = "Закон о министарствима";
const localGovernmentLaw = "Закон о локалној самоуправи";
export const prosecutionContactDirectory =
  "https://portal.sud.rs/cr/javna-tuzilastva/javna-tuzilastva";

function ministry(
  id: keyof typeof ministryDetails,
  name: string,
  article: number | string,
  summary: string,
  duties: readonly string[],
  keywords?: string,
): InstitutionProfile {
  return {
    id,
    name: `Министарство ${name}`,
    summary,
    duties,
    sources: [articleSource(ministryLaw, article)],
    keywords,
    ministryDetails: ministryDetails[id],
  };
}

export const ministries = [
  ministry(
    "unutrasnji-poslovi",
    "унутрашњих послова",
    13,
    "Министарство се стара о јавној безбедности и води послове полиције. У његовом делокругу су и личне карте, пасоши и пријава пребивалишта.",
    [
      "Штити јавни ред и безбедност",
      "Обавља послове у вези са личним исправама",
      "Води евиденцију пребивалишта",
    ],
    "МУП",
  ),
  ministry(
    "zdravlje",
    "здравља",
    18,
    "Министарство се бави организацијом здравствене заштите и обавезним здравственим осигурањем. Уређује услове рада здравствених установа и врши здравствени и санитарни надзор.",
    [
      "Планира здравствену заштиту",
      "Уређује услове рада установа",
      "Врши инспекцијски надзор",
    ],
  ),
  ministry(
    "prosveta",
    "просвете",
    17,
    "Министарство планира развој образовања од предшколског до високог. У његовој надлежности су и управни надзор у образовању и ученички и студентски стандард.",
    [
      "Планира развој образовања",
      "Врши управни надзор",
      "Брине о ученичком и студентском стандарду",
    ],
  ),
  ministry(
    "rad-i-socijalna-pitanja",
    "за рад, запошљавање, борачка и социјална питања",
    19,
    "Министарство се бави радним односима, запошљавањем и безбедношћу на раду. У његовом делокругу су и социјална заштита и права бораца.",
    [
      "Уређује област радних односа",
      "Прати тржиште рада",
      "Брине о систему социјалне заштите",
    ],
  ),
  ministry(
    "pravda",
    "правде",
    10,
    "Министарство припрема прописе из области правосуђа и обавља послове правосудне управе. Бави се и међународном правном помоћи и системом извршења кривичних санкција.",
    [
      "Припрема прописе о правосуђу",
      "Обавља послове правосудне управе",
      "Обавља послове међународне правне помоћи",
    ],
  ),
  ministry(
    "finansije",
    "финансија",
    3,
    "Министарство ради на припреми републичког буџета и пореској политици. У његовом делокругу су јавни дуг и управљање средствима Републике.",
    [
      "Ради на припреми буџета",
      "Припрема пореске прописе",
      "Бави се јавним дугом",
    ],
  ),
  ministry(
    "privreda",
    "привреде",
    4,
    "Министарство припрема политику развоја привреде и прати њено спровођење. Предлаже мере за подстицање инвестиција и бави се прописима о привредним друштвима.",
    [
      "Планира развој привреде",
      "Предлаже подстицаје за улагања",
      "Ради на прописима о привредним друштвима",
    ],
  ),
  ministry(
    "poljoprivreda",
    "пољопривреде, шумарства и водопривреде",
    5,
    "Министарство планира развој пољопривреде и прати производњу и тржиште хране. Обавља и послове у области ветеринарства, шума и управљања водама.",
    [
      "Планира развој пољопривреде",
      "Бави се заштитом здравља животиња",
      "Обавља послове шумарства и водопривреде",
    ],
  ),
  ministry(
    "zivotna-sredina",
    "заштите животне средине",
    6,
    "Министарство се бави заштитом природе и квалитетом животне средине. У његовој надлежности су и управљање отпадом и инспекцијски надзор у овој области.",
    [
      "Бави се заштитом природе",
      "Уређује управљање отпадом",
      "Врши надзор у области животне средине",
    ],
  ),
  ministry(
    "saobracaj-i-infrastruktura",
    "грађевинарства, саобраћаја и инфраструктуре",
    7,
    "Министарство се бави грађевинарством, урбанизмом и просторним планирањем. Планира развој саобраћајног система и ради на пројектима попут изградње путева и пруга.",
    [
      "Ради на прописима о изградњи",
      "Бави се просторним планирањем",
      "Развија саобраћајну инфраструктуру",
    ],
  ),
  ministry(
    "rudarstvo-i-energetika",
    "рударства и енергетике",
    8,
    "Министарство планира развој рударства и енергетике. Бави се и геолошким истраживањима минералних сировина и снабдевањем енергентима.",
    [
      "Планира развој енергетике",
      "Бави се рударством",
      "Планира геолошка истраживања",
    ],
  ),
  ministry(
    "trgovina",
    "унутрашње и спољне трговине",
    9,
    "Министарство прати тржиште и припрема мере за унутрашњу и спољну трговину. У његовом делокругу су и заштита потрошача и тржишни инспекцијски надзор.",
    [
      "Припрема трговинске мере",
      "Бави се заштитом потрошача",
      "Врши тржишни надзор",
    ],
  ),
  ministry(
    "drzavna-uprava",
    "државне управе и локалне самоуправе",
    11,
    "Министарство се бави организацијом државне управе и системом локалне самоуправе. Његови послови обухватају и матичне књиге, јединствени бирачки списак и управну инспекцију.",
    [
      "Ради на уређењу државне управе",
      "Пружа подршку општинама и градовима",
      "Води јединствени бирачки списак",
    ],
  ),
  ministry(
    "ljudska-i-manjinska-prava",
    "за људска и мањинска права и друштвени дијалог",
    12,
    "Министарство ради на унапређењу људских и мањинских права и прати примену прописа у тој области. Сарађује с националним саветима националних мањина и подстиче друштвени дијалог.",
    [
      "Прати остваривање људских и мањинских права",
      "Сарађује с националним саветима",
      "Подстиче друштвени дијалог",
    ],
  ),
  ministry(
    "odbrana",
    "одбране",
    14,
    "Министарство се бави политиком и планирањем одбране земље. Ради и на планирању развоја Војске Србије и пословима војне обавезе.",
    [
      "Планира одбрану земље",
      "Планира развој Војске Србије",
      "Обавља послове војне обавезе",
    ],
  ),
  ministry(
    "spoljni-poslovi",
    "спољних послова",
    15,
    "Министарство спроводи спољну политику и одржава дипломатске односе. Преко дипломатско-конзуларних представништава пружа конзуларну помоћ држављанима Србије у иностранству.",
    [
      "Спроводи спољну политику",
      "Одржава дипломатске односе",
      "Обавља конзуларне послове",
    ],
    "амбасада конзулат",
  ),
  ministry(
    "evropske-integracije",
    "за европске интеграције",
    16,
    "Министарство усклађује рад државних органа у процесу приступања Европској унији. Координира преговоре и прати усклађивање домаћих прописа са прописима Уније.",
    [
      "Координира приступне преговоре",
      "Прати усклађивање прописа",
      "Координира програмирање помоћи Европске уније",
    ],
    "ЕУ",
  ),
  ministry(
    "porodica-i-demografija",
    "за бригу о породици и демографију",
    20,
    "Министарство се бави породичноправном заштитом и подршком породицама са децом. Прати демографска кретања и припрема мере популационе политике.",
    [
      "Бави се породичноправном заштитом",
      "Ради на подршци породицама са децом",
      "Припрема мере популационе политике",
    ],
  ),
  ministry(
    "sport",
    "спорта",
    21,
    "Министарство спроводи националну политику развоја спорта. Прати рад у области спорта и учествује у реализацији пројеката спортске инфраструктуре.",
    [
      "Спроводи политику развоја спорта",
      "Врши надзор у области спорта",
      "Ради на спортској инфраструктури",
    ],
  ),
  ministry(
    "kultura",
    "културе",
    22,
    "Министарство подржава развој културе и уметничког стваралаштва. Бави се и заштитом културног наслеђа и међународном сарадњом у култури.",
    [
      "Подржава уметничко стваралаштво",
      "Бави се заштитом културног наслеђа",
      "Сарађује са иностранством у области културе",
    ],
  ),
  ministry(
    "briga-o-selu",
    "за бригу о селу",
    23,
    "Министарство прати положај сеоског становништва и предлаже мере за боље услове живота и рада на селу. Подстиче и очување сеоске традиције.",
    [
      "Прати положај сеоског становништва",
      "Предлаже мере за развој села",
      "Подстиче очување традиције",
    ],
  ),
  ministry(
    "nauka-i-inovacije",
    "науке, технолошког развоја и иновација",
    "23а",
    "Министарство планира и подржава научноистраживачки и технолошки развој. У његовом делокругу су и иновације и сарадња са иностранством у области науке.",
    [
      "Планира развој науке",
      "Подстиче технолошки развој и иновације",
      "Подржава међународну научну сарадњу",
    ],
  ),
  ministry(
    "turizam-i-omladina",
    "туризма и омладине",
    "23б",
    "Министарство планира развој туризма и врши инспекцијски надзор у тој области. Спроводи и омладинску политику и подржава локалне канцеларије за младе.",
    [
      "Планира развој туризма",
      "Врши туристички инспекцијски надзор",
      "Спроводи омладинску политику",
    ],
  ),
  ministry(
    "informisanje-i-telekomunikacije",
    "информисања и телекомуникација",
    "23в",
    "Министарство прати примену прописа о јавном информисању. Припрема политику и прописе за електронске комуникације, поштански саобраћај и информационо друштво.",
    [
      "Прати примену прописа о информисању",
      "Планира развој електронских комуникација",
      "Бави се поштанским саобраћајем",
    ],
  ),
  ministry(
    "javna-ulaganja",
    "за јавна улагања",
    "23г",
    "Министарство усклађује пројекте обнове и унапређења објеката јавне намене. Прикупља податке о потребама за обновом и стручно оцењује реализацију пројеката.",
    [
      "Усклађује пројекте јавне обнове",
      "Прикупља податке о потребама за обновом",
      "Оцењује реализацију пројеката",
    ],
  ),
];

const speakerSource = {
  title: "Председник Народне скупштине",
  href: "https://www.parlament.gov.rs/народна-скупштина/организација-и-стручна-служба/председник-народне-скупштине.287.html",
};
const deputyMinistries = ["finansije", "unutrasnji-poslovi"] as const;

export const institutionGroups: readonly InstitutionGroup[] = [
  {
    id: "drzavna-vlast",
    title: "Државна власт",
    description: "Закони, државна политика и представљање Србије",
    profiles: [
      {
        id: "narodna-skupstina",
        name: "Народна скупштина",
        summary:
          "Народна скупштина је представничко тело у којем посланици расправљају и гласају о законима и другим одлукама Републике.",
        duties: [
          "Доноси законе",
          "Усваја републички буџет",
          "Бира Владу, надзире њен рад и може да гласа о неповерењу",
        ],
        sources: [constitution(98), constitution(99), constitution(130)],
        mapId: "narodna-skupstina",
        keywords: "парламент народни посланици одбори",
        leadership: {
          heading: "Петнаести сазив",
          description: "Председник Народне скупштине је Александар Чупић.",
          links: [
            { title: "Народни посланици", href: "/institucije/skupstina" },
            { title: "Одбори", href: "/institucije/skupstina/odbori" },
          ],
          sources: [speakerSource],
          accessedAt: "2026-11-26",
        },
      },
      {
        id: "predsednik-republike",
        name: "Председник Републике",
        summary:
          "Председник се бира непосредно и представља Србију у земљи и иностранству.",
        duties: [
          "Предлаже Скупштини кандидата за председника Владе",
          "Проглашава закон указом или га враћа Скупштини на поновно одлучивање",
          "Поставља и опозива амбасадоре на предлог Владе",
        ],
        sources: [
          constitution(112),
          constitution(113),
          constitution(114),
          constitution(120),
        ],
        mapId: "vlast",
        leadership: {
          heading: "Ко обавља дужност",
          description:
            "Александар Чупић, председник Народне скупштине, привремено замењује председника Републике у складу са чланом 120. Устава.",
          links: [],
          sources: [
            speakerSource,
            {
              title: "Престанак мандата председника Републике",
              href: "https://www.predsednik.rs/predsednik/na-celu-srbije",
            },
          ],
          accessedAt: "2026-11-26",
        },
      },
      {
        id: "vlada",
        name: "Влада Републике Србије",
        summary:
          "Влада је носилац извршне власти. Председник Владе води њен рад и усклађује рад њених чланова.",
        duties: [
          "Утврђује и води државну политику",
          "Извршава законе и доноси уредбе за њихово извршавање",
          "Предлаже законе Народној скупштини",
          "Усмерава и надзире рад органа државне управе",
        ],
        sources: [constitution(122), constitution(123), constitution(125)],
        mapId: "vlada",
        keywords: "премијер",
        leadership: {
          heading: "Руководство Владе",
          description:
            "Ђуро Мацут је председник Владе. Влада ради у техничком мандату.",
          links: [
            ...deputyMinistries.map((id) => ({
              title:
                ministryDetails[id].minister.name +
                " · " +
                ministryDetails[id].minister.title,
              href: "#institucija-" + id,
            })),
            { title: "Сва министарства", href: "#ministarstva" },
            { title: "Министри без портфеља", href: "#ministri-bez-portfelja" },
          ],
          sources: [
            {
              title: "Саопштење Владе од 24. новембра",
              href: "https://www.srbija.gov.rs/vest/1012023/macut-uputio-saucesce-povodom-smrti-mitropolita-backog-irineja.php",
            },
          ],
          accessedAt: "2026-11-26",
        },
      },
    ],
  },
  {
    id: "ministarstva",
    title: "Министарства",
    description: "Државна управа по областима",
    source: articleSource(ministryLaw, 2),
    note: caretakerGovernment,
    profiles: ministries,
    subsection: {
      id: "ministri-bez-portfelja",
      title: "Министри без портфеља",
      description: "Посебна задужења чланова Владе Републике Србије",
      source: articleSource("Закон о Влади", 10),
      profiles: ministersWithoutPortfolio.map(
        ({ id, name, summary, details }) => ({
          id,
          name,
          indexName: details.minister.name,
          summary,
          duties: [],
          sources: [articleSource("Закон о Влади", 14)],
          keywords: "министар без портфеља министарка без портфеља",
          ministryDetails: details,
        }),
      ),
    },
  },
  {
    id: "pravosudje",
    title: "Судови и јавна тужилаштва",
    description: "Суђење, кривично гоњење и оцена уставности",
    profiles: [
      {
        id: "ustavni-sud",
        name: "Уставни суд",
        summary:
          "Уставни суд одлучује да ли су закони у складу са Уставом. Одлучује и о уставним жалбама због повреде уставом зајемчених права, под условима прописаним Уставом и законом.",
        duties: [
          "Оцењује уставност закона",
          "Решава одређене сукобе надлежности",
          "Одлучује о уставним жалбама",
        ],
        sources: [constitution(167), constitution(170)],
        mapId: "ustavni-sud",
        contact: {
          details: constitutionalCourtContact,
        },
      },
      {
        id: "javno-tuzilastvo",
        name: "Јавно тужилаштво",
        mapLink: {
          title: "Мапа јавних тужилаштава",
          href: "/institucije/tuzilastva",
        },
        keywords: "тужилаштва тужилаштава мрежа хијерархија",
        summary:
          "Јавно тужилаштво је самосталан државни орган који гони учиниоце кривичних и других кажњивих дела. У кривичном поступку јавни тужилац руководи предистражним поступком, спроводи истрагу и заступа оптужбу пред судом, у складу са законом.",
        duties: [
          "Руководи предистражним поступком",
          "Спроводи истрагу",
          "Заступа оптужбу пред судом",
        ],
        sources: [
          constitution(155),
          articleSource("Законик о кривичном поступку", 43),
        ],
        contact: {
          title: "Врховно јавно тужилаштво",
          details: supremeProsecutionContact,
          directory: {
            title: "Списак контаката на Порталу правосуђа",
            href: prosecutionContactDirectory,
          },
        },
      },
      {
        id: "sudovi",
        name: "Судови",
        mapLink: { title: "Мапа судова Србије", href: "/institucije/sudovi" },
        summary:
          "Судови независно решавају спорове и одлучују о кривичној одговорности. Закон одређује пред којим судом се води предмет и који суд одлучује о правном леку.",
        duties: [
          "Решавају спорове",
          "Одлучују о кривичној одговорности",
          "Одлучују о правним лековима",
        ],
        sources: [
          constitution(142),
          constitution(143),
          articleSource("Закон о уређењу судова", 24),
        ],
        mapId: "sudovi",
        keywords:
          "основни виши апелациони врховни управни привредни прекршајни суд пресуда",
      },
    ],
  },
  {
    id: "prava-izbori-i-novac",
    title: "Избори",
    description: "Спровођење избора у Републици Србији",
    profiles: [
      {
        id: "republicka-izborna-komisija",
        name: "Републичка изборна комисија",
        summary:
          "Републичка изборна комисија спроводи изборе за народне посланике и за председника Републике заједно са локалним изборним комисијама и бирачким одборима. Стара се о законитом спровођењу избора и прописује упутства за изборне радње.",
        duties: [
          "Стара се о законитом спровођењу избора",
          "Прописује изборна упутства",
          "Утврђује и објављује резултате",
        ],
        sources: [
          articleSource("Закон о избору народних посланика", 24),
          articleSource("Закон о избору председника Републике", 5),
        ],
        keywords: "РИК гласање",
      },
    ],
  },
  {
    id: "samostalni-republicki-organi-i-tela",
    title: "Самостални републички органи и тела",
    description: "Заштита права, надзор над јавним новцем и уређивање тржишта",
    note: {
      text: "Преглед обухвата 19 институција из именика Републичке изборне комисије. За сваку су наведени њена улога и изабрани представници.",
      source: {
        title: "Именик самосталних републичких органа и тела — РИК",
        href: "https://www.rik.parlament.gov.rs/tekst/sr/91/samostalni-republicki-organi-i-tela.php",
      },
      accessedAt: "2026-11-28",
    },
    profiles: [
      ...independentProfiles,
      {
        id: "zastitnik-gradjana",
        name: "Заштитник грађана",
        summary:
          "Заштитник грађана контролише законитост и правилност рада органа управе. Ако утврди пропуст којим је повређено право, препоручује органу како да га отклони.",
        leadership: institutionLeadership(
          "Зоран Пашалић је заштитник грађана. Пре избора је председавао Прекршајним апелационим судом. Народна скупштина га је поново изабрала 2023. године.",
          "Биографија заштитника грађана",
          "https://www.ombudsman.rs/index.php/o-nama/zastitnik-gradjana",
        ),
        duties: [
          "Контролише рад управе",
          "Разматра притужбе",
          "Препоручује отклањање пропуста",
        ],
        sources: [
          articleSource("Закон о Заштитнику грађана", 19),
          articleSource("Закон о Заштитнику грађана", 37),
        ],
        mapId: "zastita-prava",
        keywords: "омбудсман",
      },
      {
        id: "poverenik-informacije-i-podaci",
        name: "Повереник за информације од јавног значаја и заштиту података о личности",
        summary:
          "Повереник одлучује о жалбама када је приступ информацијама од јавног значаја ускраћен и закон дозвољава жалбу. Надзире и примену прописа о заштити података о личности и поступа по притужбама у тој области.",
        leadership: institutionLeadership(
          "Сања Унковић је заменица која обавља дужности повереника до избора новог повереника. Милан Мариновић је генерални секретар Службе повереника.",
          "Представници Службе повереника у новембру 2026.",
          "https://poverenik.rs/51-plenarna-sednica-konsultativnog-komiteta-konvencije-108-saveta-evrope/",
        ),
        duties: [
          "Одлучује о жалбама за приступ информацијама",
          "Надзире обраду података о личности",
          "Поступа по притужбама о обради података",
        ],
        sources: [
          articleSource(
            "Закон о слободном приступу информацијама од јавног значаја",
            22,
          ),
          articleSource("Закон о заштити података о личности", 79),
          articleSource("Закон о заштити података о личности", 82),
        ],
        mapId: "zastita-prava",
        keywords: "ћутање органа приватност лични подаци",
      },
      {
        id: "poverenik-ravnopravnost",
        name: "Повереник за заштиту равноправности",
        summary:
          "Повереник разматра притужбе због дискриминације и даје мишљење о томе да ли је дошло до повреде закона. Ако утврди повреду, препоручује како да се она отклони.",
        leadership: institutionLeadership(
          "Милан Антонијевић је повереник за заштиту равноправности. Дужност је преузео од Бранкице Јанковић.",
          "Преузимање дужности повереника",
          "https://ravnopravnost.gov.rs/milan-antonijevic-preuzeo-duznost-poverenika-za-zastitu-ravnopravnosti/",
        ),
        duties: [
          "Разматра притужбе због дискриминације",
          "Даје мишљења",
          "Издаје препоруке",
        ],
        sources: [
          articleSource("Закон о забрани дискриминације", 33),
          articleSource("Закон о забрани дискриминације", 39),
        ],
      },
      {
        id: "narodna-banka-srbije",
        name: "Народна банка Србије",
        summary:
          "Главни циљ Народне банке Србије је одржавање стабилности цена. Као централна банка, води монетарну политику, издаје динарски новац и надзире пословање банака.",
        leadership: institutionLeadership(
          "Јоргованка Табаковић је гувернер Народне банке Србије. У августу 2024. започела је трећи шестогодишњи мандат.",
          "Руководство Народне банке Србије",
          "https://nbs.rs/sr_RS/o_nbs/rukovodstvo/index.html",
        ),
        duties: [
          "Води монетарну политику",
          "Издаје новац",
          "Надзире пословање банака",
        ],
        sources: [
          articleSource("Закон о Народној банци Србије", 3),
          articleSource("Закон о Народној банци Србије", 4),
        ],
        keywords: "НБС инфлација",
      },
      {
        id: "drzavna-revizorska-institucija",
        name: "Државна ревизорска институција",
        summary:
          "Државна ревизорска институција проверава како се користи јавни новац. Објављује извештаје о ревизији и даје препоруке за отклањање уочених неправилности.",
        leadership: institutionLeadership(
          "Ивица Гавриловић је председник Савета ДРИ и генерални државни ревизор. Марија Обреновић је потпредседница Савета.",
          "Актуелни Савет ДРИ",
          "https://www.dri.rs/aktuelni-savet-dri",
        ),
        duties: [
          "Проверава употребу јавних средстава",
          "Објављује извештаје о ревизији",
          "Даје препоруке",
        ],
        sources: [
          articleSource("Закон о Државној ревизорској институцији", 5),
          articleSource("Закон о Државној ревизорској институцији", 9),
        ],
        keywords: "ДРИ ревизија буџета",
      },
    ],
  },
  {
    id: "lokalni-organi",
    title: "Локална самоуправа",
    description: "Локалне одлуке, комуналне услуге и послови општинске управе",
    source: articleSource(localGovernmentLaw, 27),
    profiles: [
      {
        id: "skupstina-opstine",
        name: "Скупштина општине",
        summary:
          "Скупштину чине одборници које грађани бирају на локалним изборима. Она доноси општинске прописе и одлучује о новцу и плановима општине.",
        duties: [
          "Доноси статут, буџет и завршни рачун општине",
          "Усваја урбанистичке планове и програм развоја",
          "Бира председника општине и чланове општинског већа",
          "Уређује локалне таксе и накнаде у оквиру закона",
        ],
        sources: [
          articleSource(localGovernmentLaw, 28),
          articleSource(localGovernmentLaw, 32),
          articleSource(localGovernmentLaw, 43),
          articleSource(localGovernmentLaw, 45),
        ],
        keywords: "скупштина града одборник локални избори",
        mapLink: {
          title: "Локална самоуправа",
          href: "/institucije/lokalna-samouprava",
        },
        mapId: "lokalna-samouprava",
      },
      {
        id: "predsednik-opstine",
        name: "Председник општине",
        summary:
          "Председник представља и заступа општину. Бира га скупштина општине из реда одборника.",
        duties: [
          "Предлаже решења за питања о којима одлучује скупштина",
          "Даје налоге за извршење усвојеног буџета",
          "Усмерава и усклађује рад општинске управе",
          "Доноси појединачне акте за које је овлашћен",
        ],
        sources: [
          articleSource(localGovernmentLaw, 43),
          articleSource(localGovernmentLaw, 44),
        ],
        keywords: "градоначелник",
        mapId: "lokalna-samouprava",
      },
      {
        id: "opstinsko-vece",
        name: "Општинско веће",
        summary:
          "Општинско веће припрема предлоге за скупштину и стара се да њене одлуке буду спроведене. Председник општине је и председник већа.",
        duties: [
          "Предлаже општински статут, буџет и друге одлуке",
          "Надзире рад општинске управе",
          "У другостепеном управном поступку одлучује о правима и обавезама у пословима општине",
          "Прати рад јавних предузећа која је општина основала",
        ],
        sources: [
          articleSource(localGovernmentLaw, 45),
          articleSource(localGovernmentLaw, 46),
        ],
        keywords: "градско веће жалба",
        mapId: "lokalna-samouprava",
      },
      {
        id: "opstinska-uprava",
        name: "Општинска управа",
        summary:
          "Општинска управа обавља свакодневне административне послове општине. Поступа и у пословима које су Република или покрајина повериле општини.",
        duties: [
          "У првом степену решава о правима и обавезама у пословима општине",
          "Припрема нацрте општинских прописа и других аката",
          "Спроводи одлуке органа општине и надзире примену општинских прописа",
          "Обавља стручне и административне послове за органе општине",
        ],
        sources: [articleSource(localGovernmentLaw, 52)],
        keywords: "градска управа захтев",
      },
    ],
  },
];

export const institutionProcedures: readonly {
  title: string;
  steps: readonly { name: string; action: string; detail?: string }[];
  note?: string;
  sources: readonly InstitutionSource[];
}[] = [
  {
    title: "Како се усваја републички буџет?",
    steps: [
      {
        name: "Министар финансија",
        action: "Доставља Влади нацрт закона о буџету",
      },
      {
        name: "Влада",
        action: "Утврђује предлог буџета и шаље га Скупштини",
        detail: "Пре тога може да затражи објашњења или да измени нацрт.",
      },
      {
        name: "Народна скупштина",
        action: "Расправља и гласа о предлогу буџета",
        detail: "Усвојени буџет утврђује план прихода и расхода Републике.",
      },
    ],
    sources: [constitution(99), articleSource("Закон о буџетском систему", 42)],
  },
  {
    title: "Како се бира Влада?",
    steps: [
      {
        name: "Председник Републике",
        action: "Предлаже кандидата за председника Владе",
        detail:
          "Пре тога саслуша мишљења представника изабраних изборних листа.",
      },
      {
        name: "Кандидат за председника Владе",
        action: "Износи програм и предлаже чланове Владе",
      },
      {
        name: "Народна скупштина",
        action: "Истовремено гласа о програму и избору Владе",
        detail: "За избор је потребна већина од укупног броја посланика.",
      },
    ],
    note: "Мандат Владе почиње полагањем заклетве пред Скупштином.",
    sources: [constitution(127), constitution(128)],
  },
  {
    title: "Шта следи када Скупштина изгласа закон?",
    steps: [
      {
        name: "Народна скупштина",
        action: "Усваја закон",
        detail:
          "Председник Скупштине доставља изгласани текст председнику Републике.",
      },
      {
        name: "Председник Републике",
        action: "Проглашава закон указом или га враћа Скупштини",
        detail:
          "Ако закон врати на поновно одлучивање, шаље и писмено образложење.",
      },
    ],
    note: "Ако већина од укупног броја посланика поново изгласа закон, председник Републике дужан је да га прогласи.",
    sources: [
      constitution(113),
      articleSource("Пословник Народне скупштине", 265),
    ],
  },
];

export function filterInstitutionGroups(
  groups: readonly InstitutionGroup[],
  query: string,
) {
  const searchText = (text: string) =>
    normalizeSearch(text).replaceAll("dj", "d");
  const words = searchText(query).split(" ").filter(Boolean);
  if (!words.length) return groups;

  function matches(text: string) {
    const normalized = searchText(text);
    return words.every((word) => normalized.includes(word));
  }

  function matchingProfiles(section: InstitutionSection) {
    if (matches(section.title)) return section.profiles;
    return section.profiles.filter(
      ({
        name,
        summary,
        duties,
        keywords,
        mapLink,
        ministryDetails,
        leadership,
      }) =>
        matches(
          [
            name,
            summary,
            ...duties,
            keywords,
            mapLink?.title,
            leadership?.description,
            ministryDetails?.minister.name,
          ].join(" "),
        ),
    );
  }

  return groups
    .map((group) => {
      if (matches(group.title)) return group;
      const subsection = group.subsection;
      const subsectionProfiles = subsection && matchingProfiles(subsection);
      return {
        ...group,
        profiles: matchingProfiles(group),
        subsection:
          subsection && subsectionProfiles?.length
            ? { ...subsection, profiles: subsectionProfiles }
            : undefined,
      };
    })
    .filter((group) => group.profiles.length > 0 || group.subsection);
}
