import { authorityMaps } from "@/lib/authority-maps";

import type { HierarchyConnection, MapCopy } from "@/lib/institution-hierarchy";
const relationLabels = {
  higher: ["Непосредно виши суд", "Непосредно нижи судови"],
  conditional: [
    "Виши суд за одређене жалбе и унутрашње уређење",
    "Основни судови за које је надлежан у одређеним питањима",
  ],
  appellate: [
    "Непосредно виши апелациони суд",
    "Основни судови у апелационом подручју",
  ],
  department: ["Суд коме припада одељење", "Одељења ван седишта суда"],
  territory: [
    "Одељења чије подручје обухвата подручје овог суда",
    "Подручје одељења одређено је према овим судовима",
  ],
  transfer: ["Надлежност привремено врши", "Привремено преузета надлежност"],
} satisfies Record<HierarchyConnection["kind"], [string, string]>;

const transitional = {
  kind: "transitional",
  text: "Прелазни законски положај",
} as const;
const election = { kind: "elects", text: "Избор извршних органа" } as const;

const placeLabels = {
  subject: "место или орган",
  search: "Претрага органа и места",
  form: "Претрага органа и места",
  placeholder: "Пронађите орган или место",
  empty: "Нема места или органа за овај упит.",
  children: "Повезани органи",
  relationHeadings: {
    covers: ["Територијални обухват", "Представнички органи за ово место"],
    elects: ["Скупштина која бира овај орган", "Скупштина бира извршне органе"],
  },
} as const;
export const mapLabels = {
  prosecutions: {
    childHeading: "Непосредно нижа тужилаштва",
    legend: [
      { kind: "higher", text: "Веза са непосредно вишим тужилаштвом" },
      transitional,
    ],
    title: "Мапа хијерархије јавних тужилаштава",
    subject: "тужилаштво",
    search: "Претрага тужилаштава",
    form: "Претрага јавних тужилаштава",
    placeholder: "Пронађите тужилаштво или град",
    empty: "Нема тужилаштава за овај упит.",
    views: "Приказ тужилаштава",
    children: "Нижа тужилаштва",
    columns: [
      "Основна",
      "Виша",
      "Апелациона",
      "Врховно",
      "Апелациона",
      "Виша",
      "Основна",
    ],
  },
  courts: {
    relationHeadings: relationLabels,
    legend: [
      { kind: "higher", text: "Непосредно виши суд" },
      { kind: "conditional", text: "Виши суд у одређеним питањима" },
      { kind: "department", text: "Одељење суда" },
      { kind: "territory", text: "Територијални обухват" },
      { kind: "transfer", text: "Привремено пренета надлежност" },
      transitional,
    ],
    extraConnections: {
      label: "Подручја одељења и пренета надлежност",
      kinds: ["territory", "transfer"],
    },
    title: "Мапа судова Србије",
    subject: "суд",
    search: "Претрага судова",
    form: "Претрага судова",
    placeholder: "Пронађите суд или место",
    empty: "Нема судова за овај упит.",
    views: "Приказ судова",
    children: "Судови и одељења",
    columns: [
      "Основни",
      "Судови и одељења",
      "Апелациони и Управни",
      "Републички ниво",
      "Апелациони и Управни",
      "Судови и одељења",
      "Основни",
    ],
  },
  local: {
    legend: [election, { kind: "covers", text: "Место и локална скупштина" }],
    ...placeLabels,
    title: authorityMaps.local.title,
    views: "Приказ локалне самоуправе",
    columns: ["Градови и општине", "Локалне скупштине", "Извршни органи"],
  },
  provincial: {
    legend: [election, { kind: "covers", text: "Територија АП Војводине" }],
    ...placeLabels,
    title: authorityMaps.provincial.title,
    views: "Приказ покрајинске власти",
    columns: ["Градови и општине", "Покрајински органи", "Градови и општине"],
  },
} as const satisfies Record<string, MapCopy>;
