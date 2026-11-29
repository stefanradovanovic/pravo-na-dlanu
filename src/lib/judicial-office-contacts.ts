import type { InstitutionContact } from "./institution-directory";

export const constitutionalCourtContact: InstitutionContact = {
  addresses: ["Булевар краља Александра 15, Београд"],
  phone: {
    label: "Писарница · обавештења о предметима од 9 до 14 часова",
    number: "+381 11 285 53 29",
  },
  email: {
    label: "Информације од јавног значаја",
    address: "informacija@ustavni.sud.rs",
  },
  source: "https://www.ustavni.sud.rs/kontakt",
};

export const supremeProsecutionContact: InstitutionContact = {
  addresses: ["Немањина 22–26, Београд"],
  phone: { number: "+381 11 3613 702" },
  email: {
    label: "Кабинет",
    address: "kabinet@vrhovnojt.gov.rs",
  },
  source:
    "https://portal.sud.rs/cr/javna-tuzilastva/republicko-javno-tuzilastvo",
};
