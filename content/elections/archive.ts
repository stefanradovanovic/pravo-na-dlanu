import type { Election, ElectionEra } from "../../src/lib/elections-types";
import historicalRecords from "./history.json";
import { regionalElections } from "./regional";
import { republicElections } from "./republic";

const periods = [
  {
    id: "republic",
    title: "Самостална Србија",
    period: "2006–2026.",
    from: 2006,
    description:
      "После престанка државне заједнице, Србија је наставила као самостална држава. Републички, покрајински и локални избори и даље имају засебне резултате, чак и када се одрже истог дана.",
  },
  {
    id: "transition",
    title: "Од савезних избора до државне заједнице",
    period: "2000–2005.",
    from: 2000,
    description:
      "У септембру 2000. бирани су органи СР Југославије, а у децембру Народна скупштина Србије. СР Југославију је 2003. заменила Државна заједница Србија и Црна Гора.",
  },
  {
    id: "multiparty",
    title: "Повратак вишестраначких избора",
    period: "1990–1999.",
    from: 1990,
    description:
      "У децембру 1990. грађани су бирали 250 народних посланика и председника Србије. Од 1992. одржавали су се и засебни избори за савезне институције СР Југославије.",
  },
  {
    id: "after-tito",
    title: "После Тита",
    period: "1980–1989.",
    from: 1980,
    description:
      "После Титове смрти 1980. наставио је да ради делегатски систем СФРЈ. Избори делегација и делегатских скупштина одржани су 1982, 1986. и 1989. Председништво СР Србије и савезно Председништво били су различити органи.",
  },
  {
    id: "yugoslavia",
    title: "Социјалистичка Југославија",
    period: "1945–1979.",
    from: 1945,
    description:
      "Послератни избори обухватали су савезну Југославију и Србију као њену републику. Начин избора и састав скупштина мењали су се, а Устав из 1974. увео је систем делегатских скупштина.",
  },
  {
    id: "pre-1945",
    title: "Кнежевина, краљевине и међуратни избори",
    period: "1858–1944.",
    from: 1858,
    description:
      "Одабрани записи из XIX века и избори из статистичког прегледа од 1903. прате смену држава и изборних правила. Извори разликују резултате за целу државу и за подручје Србије.",
  },
];

const historicalElections: Election[] = historicalRecords.map((record) => ({
  ...record,
  dateLabel: record.dateLabel ?? undefined,
  details: record.details ?? undefined,
  kind: record.kind as Election["kind"],
  level: record.level as Election["level"],
}));

const elections = [
  ...republicElections,
  ...regionalElections,
  ...historicalElections,
];

export const electionEras: ElectionEra[] = periods.map(
  ({ from, ...period }, index) => ({
    ...period,
    elections: elections
      .filter(
        ({ year }) =>
          year >= from && (index === 0 || year < periods[index - 1].from),
      )
      .sort((first, second) => second.year - first.year),
  }),
);
