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
    "Хронологија избора у Србији, исходи, мандати и извори по годинама.",
};

export default function ElectionsPage() {
  return (
    <>
      <ElectionsIntro active="archive" />
      <div className="elections-content">
        <h2>Избори кроз време</h2>
        <p className="heading-description">
          Прегледај исходе по годинама или отвори запис да видиш детаље и
          изворе.
        </p>
        <details className="elections-details elections-coverage">
          <summary>
            <ChevronDown aria-hidden="true" size={16} /> Шта обухвата архива?
          </summary>
          <div className="elections-detail-body">
            <p>
              Од 1990. до 28. новембра 2026. обухваћени су сви одржани општи
              избори за Народну скупштину и председника Републике, укључујући
              неуспеле председничке поступке. Поновљено гласање на појединим
              бирачким местима припада истом изборном запису.
            </p>
            <p>
              Савезни записи односе се на институције Југославије или Државне
              заједнице Србија и Црна Гора. Гласови и мандати односе се на
              подручје које наведени извор обухвата у то време. Код покрајинских
              и локалних избора извор покрива Војводину, односно појединачни
              град или општину.
            </p>
            <p>
              Ранији периоди дају хронологију доступну у наведеним изворима.
              Локални записи покривају главне циклусе и одабране градске изборе.
              Појединачни допунски избори, референдуми и избори националних
              савета нису у овом прегледу. Бројчане табеле приказују издвојене
              резултате, а потпуни обухват сваког извештаја види се у извору.
            </p>
            <a href="https://stat.gov.rs/sr-cyrl/oblasti/izbori/spisak-izbora-i-referenduma/">
              РЗС · Списак избора и референдума
            </a>
          </div>
        </details>
        <ElectionArchive eras={electionEras} />
      </div>
    </>
  );
}
