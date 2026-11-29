export const authorityMaps = {
  local: {
    title: "Локална самоуправа",
    href: "/institucije/lokalna-samouprava",
    description:
      "Пронађите свој град или општину, локалну скупштину и извршне органе које она бира.",
  },
  provincial: {
    title: "Покрајинска власт",
    href: "/institucije/pokrajinska-vlast",
    description:
      "Истражите Скупштину АП Војводине, Покрајинску владу и градове и општине на територији покрајине.",
  },
} as const;

export type AuthorityMap = keyof typeof authorityMaps;
