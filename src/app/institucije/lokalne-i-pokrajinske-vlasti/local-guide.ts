import type { HierarchyGuide } from "@/lib/institution-hierarchy";

export function localGuide(city: boolean): HierarchyGuide {
  const assembly = city ? "Скупштина града" : "Скупштина општине";
  const council = city ? "Градско веће" : "Општинско веће";
  return {
    title: "Како се одлучује",
    sections: [
      {
        title: "Кога бирам на изборима?",
        text: `На локалним изборима бирате одборнике. Они затим бирају ${city ? "градоначелника" : "председника општине"} и чланове већа.`,
      },
      {
        title: "Ко одлучује о буџету?",
        text: `${council} предлаже ${city ? "градски" : "општински"} буџет. ${assembly} разматра предлог и гласа о томе како ће се новац распоредити.`,
      },
      {
        title: "Ко спроводи одлуке?",
        text: `${council} се стара о извршавању одлука скупштине. ${city ? "Градска" : "Општинска"} управа примењује прописе и решава о појединачним правима и обавезама грађана у пословима из своје надлежности.`,
      },
    ],
    sources: [
      {
        title:
          "Избори и одлучивање · Закон о локалној самоуправи, чл. 28, 32, 43–46 и 66",
        href: "/propisi/zakon-o-lokalnoj-samoupravi#clan-28",
      },
      {
        title: "Послови управе · члан 52.",
        href: "/propisi/zakon-o-lokalnoj-samoupravi#clan-52",
      },
    ],
  };
}
