export const historicalSource =
  "https://www.stalnapostavka.arhiv-beograda.org/sr/postavka/politicki-zivot/stranacki-zivot.html";

export const historicalParties = [
  {
    id: "narodna-radikalna",
    year: 1881,
    title: "Народна радикална странка",
    portrait: "nikola-pasic",
    role: "Вођа странке",
    description:
      "Радикали су се организовали у Кнежевини Србији. Њихов програм истицао је народну самоуправу.",
    fact: "На дан оснивања странке њен програм је изашао у новинама. Читаоци су га могли наћи у листу „Самоуправа“.",
    election: "kraljevina-srbija-1903",
    electionLabel: "Парламентарни избори 1903.",
  },
  {
    id: "samostalna-radikalna",
    year: 1904,
    title: "Самостална радикална странка",
    portrait: "ljubomir-davidovic",
    role: "Један од вођа странке",
    description:
      "Издвојила се из млађег крила радикала после разилажења око односа према династији Обреновић.",
    fact: "Док су радикали имали „Самоуправу“, самосталци су свој програм 1904. објавили у листу „Одјек“.",
    election: "kraljevina-srbija-1905",
    electionLabel: "Парламентарни избори 1905.",
  },
  {
    id: "demokratska-1919",
    year: 1919,
    title: "Демократска странка у Краљевини СХС",
    portrait: "ljubomir-davidovic",
    role: "Један од оснивача и председник странке",
    description:
      "Настала је у новој југословенској држави. Међу оснивачима био је Љубомир Давидовић, раније један од вођа самосталних радикала.",
    fact: "Давидовић је два пута предводио владу, 1919. и 1924. године. Пре тога је водио и министарство просвете.",
    election: "kraljevina-shs-1920",
    electionLabel: "Избори за Уставотворну скупштину 1920.",
  },
  {
    id: "jugoslovenska-radikalna-zajednica",
    year: 1935,
    title: "Југословенска радикална заједница",
    portrait: "milan-stojadinovic",
    role: "Председник странке",
    description:
      "Окупила је део радикала, словеначких клерикалаца и босанскохерцеговачких муслимана у Краљевини Југославији.",
    fact: "Стојадиновића је на челу владе 1939. наследио Драгиша Цветковић, који је исте године постигао споразум са Влатком Мачеком.",
    election: "kraljevina-jugoslavija-1938",
    electionLabel: "Парламентарни избори 1938.",
  },
] as const;

export type HistoricalParty = (typeof historicalParties)[number];
