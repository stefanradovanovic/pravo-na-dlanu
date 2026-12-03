import { SourceLink } from "@/components/source-link";
import type { Metadata } from "next";
import { ChevronDown } from "lucide-react";
import { electionEras } from "../../../content/elections/archive";
import { siteMetadata } from "@/lib/social-metadata";
import { ElectionArchive } from "./election-archive";
import { ElectionsIntro } from "./elections-intro";

export const metadata: Metadata = {
  ...siteMetadata("/izbori"),
  title: "Избори у Србији",
  description:
    "Од Светоандрејске скупштине до данас. Истражи изборе у Србији кроз портрете, излазност, гласове и расподелу мандата.",
};

export default function ElectionsPage() {
  return (
    <>
      <ElectionsIntro active="archive" />
      <div className="elections-content">
        <header className="elections-archive-intro">
          <div>
            <h2>Избори кроз време</h2>
            <p className="heading-description">
              Од Светоандрејске скупштине до данас. Истражи ко је гласао, ко је
              добио поверење и како су се гласови претварали у мандате.
            </p>
          </div>
          <details className="elections-details elections-coverage">
            <summary>
              <ChevronDown aria-hidden="true" size={16} /> Шта обухвата архива?
            </summary>
            <div className="elections-detail-body">
              <p>
                Од 1990. до 29. новембра 2026. обухваћени су сви одржани општи
                избори за Народну скупштину и председника Републике, укључујући
                неуспеле председничке поступке. Поновљено гласање на појединим
                бирачким местима припада истом изборном запису.
              </p>
              <p>
                Савезни записи односе се на институције Југославије или Државне
                заједнице Србија и Црна Гора. Гласови и мандати односе се на
                подручје које наведени извор обухвата у то време. Наслови уз
                податке означавају када се састав скупштине и излазност односе
                на различите територије.
              </p>
              <p>
                Ранији периоди дају хронологију доступну у наведеним изворима.
                Локални записи покривају главне циклусе и одабране градове и
                општине. Када РЗС обједињује више локалних избора, уз број је
                назначен цео циклус. Појединачни допунски избори, референдуми и
                избори националних савета нису у овом прегледу. Наслов табеле
                означава да ли она приказује све резултате, листе које су добиле
                мандате или избор из извештаја.
              </p>
              <p>
                За израчунате уделе наведен је основ. Неки извештаји броје све
                дате гласове, неки само важеће, а неки све који су приступили
                гласању. Удео мандата рачуна се према броју места у телу или
                делу скупштине који се бирао. Излазност се односи на уписане
                бираче у назначеном кругу и подручју.
              </p>
              <SourceLink href="https://stat.gov.rs/sr-cyrl/oblasti/izbori/spisak-izbora-i-referenduma/">
                РЗС · Списак избора и референдума
              </SourceLink>
            </div>
          </details>
        </header>
        <ElectionArchive eras={electionEras} />
      </div>
    </>
  );
}
