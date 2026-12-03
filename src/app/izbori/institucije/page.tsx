import { SourceLink } from "@/components/source-link";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import {
  electionLawPaths,
  rikRoster,
} from "../../../../content/elections/institutions";
import { siteMetadata } from "@/lib/social-metadata";
import { ElectionsIntro } from "../elections-intro";

export const metadata: Metadata = {
  ...siteMetadata("/izbori/institucije"),
  title: "Изборне институције",
  description:
    "Надлежности, састав и именовање РИК-а и других органа који спроводе изборе у Србији.",
};

const institutions = [
  { id: "rik", label: "РИК" },
  { id: "pik", label: "Покрајинска изборна комисија" },
  { id: "lokalne-komisije", label: "Локалне изборне комисије" },
  { id: "biracki-odbor", label: "Бирачки одбори" },
  { id: "biracki-spisak", label: "Ко води бирачки списак" },
  { id: "sudska-zastita", label: "Судска заштита" },
];

export default function ElectionInstitutionsPage() {
  return (
    <>
      <ElectionsIntro active="institutions" />
      <div className="elections-content">
        <h2>Изборне институције</h2>
        <p className="heading-description">
          Ко спроводи изборе, ко именује чланове и где се објављују одлуке.
        </p>
        <div className="elections-archive-layout elections-guide-layout">
          <nav aria-label="Списак изборних институција" className="page-index">
            <p>На овој страници</p>
            <ul>
              {institutions.map(({ id, label }) => (
                <li key={id}>
                  <a href={`#${id}`}>{label}</a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="elections-guide-main">
            <section id="rik" className="elections-guide-section">
              <h3>Републичка изборна комисија (РИК)</h3>
              <p>
                РИК се стара о спровођењу републичких избора. Доноси упутства,
                одлучује о листама за народне посланике и кандидатурама за
                председника Републике и објављује укупне резултате. На
                парламентарним изборима додељује мандате. У законом предвиђеним
                случајевима одлучује о приговорима. Рад комисије је јаван.
              </p>

              <h4>Ко именује чланове?</h4>
              <p>
                Народна скупштина именује председника и његовог заменика, 16
                чланова и 16 заменика чланова. Посланичке групе предлажу чланове
                и заменике према заступљености и правилима из закона. Секретар,
                заменик секретара и два учесника задужена за статистику
                учествују без права одлучивања.
              </p>
              <p>
                Стални састав ради до именовања новог. Нови сазив Народне
                скупштине има шест месеци од конституисања да именује нови
                стални састав.
              </p>

              <h4>Објављени стални састав</h4>
              <p className="elections-meta">
                Према списку РИК-а, прегледаном {rikRoster.date}
              </p>
              <dl className="elections-office-list elections-leadership">
                <div>
                  <dt>Председник</dt>
                  <dd>{rikRoster.chair}</dd>
                </div>
                <div>
                  <dt>Заменик председника</dt>
                  <dd>{rikRoster.deputyChair}</dd>
                </div>
              </dl>
              <details className="elections-details">
                <summary>
                  <ChevronDown aria-hidden="true" size={16} /> Чланови и
                  заменици чланова
                </summary>
                <div className="elections-detail-body">
                  <table className="elections-results elections-members">
                    <caption>Чланови сталног састава РИК-а</caption>
                    <thead>
                      <tr>
                        <th scope="col">Члан</th>
                        <th scope="col">Заменик члана</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rikRoster.members.map(([member, deputy]) => (
                        <tr key={member}>
                          <th scope="row">{member}</th>
                          <td>{deputy}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p>
                    <strong>Стручна подршка.</strong> Секретар је{" "}
                    {rikRoster.secretary}, заменица секретара{" "}
                    {rikRoster.deputySecretary}, а за статистику су задужени{" "}
                    {rikRoster.statisticians.join(" и ")}.
                  </p>
                </div>
              </details>

              <h4>Како настаје проширени састав?</h4>
              <p>
                На парламентарним изборима подносилац проглашене листе може да
                предложи једног члана и једног заменика у проширени састав. На
                председничким изборима то право има предлагач проглашеног
                кандидата. РИК именује предложене представнике ако испуњавају
                услове и ради у проширеном саставу док укупан извештај о
                резултатима не постане коначан.
              </p>
              <ul className="elections-sources elections-guide-references">
                <li>
                  <SourceLink href={rikRoster.source}>РИК · Званични састав комисије</SourceLink>
                </li>
                <li>
                  <Link href={`${electionLawPaths.assembly}#clan-17`}>
                    Закон о избору народних посланика, чл. 17–26.
                  </Link>
                </li>
                <li>
                  <Link href={electionLawPaths.president}>
                    Закон о избору председника Републике
                  </Link>
                </li>
              </ul>
            </section>

            <section id="pik" className="elections-guide-section">
              <h3>Покрајинска изборна комисија (ПИК)</h3>
              <p>
                Спроводи изборе за посланике у Скупштину АП Војводине.
                Проглашава листе, усклађује рад органа који спроводе те изборе и
                објављује укупан резултат за покрајину.
              </p>
              <p>
                Скупштина АП Војводине именује председника, 14 чланова и њихове
                заменике, као и учеснике у раду без права одлучивања.
              </p>
              <ul className="elections-sources elections-guide-references">
                <li>
                  <SourceLink href="https://pik.skupstinavojvodine.gov.rs/Strana/pik">
                    ПИК · Надлежности
                  </SourceLink>
                </li>
                <li>
                  <SourceLink href="https://pik.skupstinavojvodine.gov.rs/Strana/sastav">
                    ПИК · Имена чланова и заменика
                  </SourceLink>
                </li>
              </ul>
            </section>

            <section id="lokalne-komisije" className="elections-guide-section">
              <h3>Локалне изборне комисије</h3>
              <p>
                На републичким изборима организују гласање на свом подручју,
                именују бирачке одборе у оквиру своје надлежности и РИК-у шаљу
                збирне резултате. Када се бирају одборници, надлежна градска или
                општинска комисија проглашава листе и објављује укупан резултат
                за тај град или општину.
              </p>
              <p>
                Стални састав именује локална скупштина. Уз председника и
                његовог заменика, комисија има 6, 8, 10 или 12 чланова и исто
                толико заменика, према броју уписаних бирача.
              </p>
              <ul className="elections-sources elections-guide-references">
                <li>
                  <SourceLink href="https://www.rik.parlament.gov.rs/tekst/105783/adresar-lokalnih-izbornih-komisija.php">
                    РИК · Адресар локалних изборних комисија
                  </SourceLink>
                </li>
                <li>
                  <Link href={`${electionLawPaths.assembly}#clan-27`}>
                    Закон о избору народних посланика, чл. 27–33.
                  </Link>
                </li>
                <li>
                  <Link href={`${electionLawPaths.local}#clan-18`}>
                    Закон о локалним изборима, чл. 18–25.
                  </Link>
                </li>
              </ul>
            </section>

            <section id="biracki-odbor" className="elections-guide-section">
              <h3>Бирачки одбори</h3>
              <p>
                На бирачком месту проверавају идентитет и упис, уручују листиће
                и обезбеђују тајност гласања. По затварању броје гласове и
                предају записник и изборни материјал.
              </p>
              <p>
                У сталном саставу имају председника и два члана са заменицима.
                На парламентарним изборима их по правилу именује локална изборна
                комисија, а у иностранству и заводима за извршење кривичних
                санкција именује их РИК. Проглашене листе могу предложити
                представнике за проширени састав.
              </p>
              <ul className="elections-sources elections-guide-references">
                <li>
                  <Link href={`${electionLawPaths.assembly}#clan-34`}>
                    Закон о избору народних посланика, чл. 34–41.
                  </Link>
                </li>
                <li>
                  <Link href="/izbori/kako-funkcionisu#od-listica-do-mandata">
                    Прочитај како изгледа гласање и пребројавање
                  </Link>
                </li>
              </ul>
            </section>

            <section id="biracki-spisak" className="elections-guide-section">
              <h3>Ко води бирачки списак?</h3>
              <p>
                Јединствени бирачки списак води министарство надлежно за послове
                управе. Општинске и градске управе ажурирају податке за своје
                подручје до закључења списка. Бирачки одбор на дан гласања
                користи извод за своје бирачко место.
              </p>
              <ul className="elections-sources elections-guide-references">
                <li>
                  <SourceLink href="https://upit.birackispisak.gov.rs/">
                    Провери упис у бирачки списак
                  </SourceLink>
                </li>
                <li>
                  <Link href={`${electionLawPaths.voterRoll}#clan-2`}>
                    Закон о јединственом бирачком списку
                  </Link>
                </li>
              </ul>
            </section>

            <section id="sudska-zastita" className="elections-guide-section">
              <h3>Судска заштита</h3>
              <p>
                Изборне комисије одлучују о захтевима и приговорима за које су
                надлежне. По жалби на решење РИК-а о приговору одлучује Управни
                суд у законом предвиђеним случајевима. На локалним изборима за
                жалбу против решења о приговору надлежан је виши суд према
                седишту локалне скупштине.
              </p>
              <ul className="elections-sources elections-guide-references">
                <li>
                  <Link href={`${electionLawPaths.assembly}#clan-156`}>
                    Закон о избору народних посланика, чл. 156–158.
                  </Link>
                </li>
                <li>
                  <Link href={`${electionLawPaths.local}#clan-85`}>
                    Закон о локалним изборима, члан 85.
                  </Link>
                </li>
                <li>
                  <Link href="/izbori/kako-funkcionisu#zastita-izbornog-prava">
                    Када бирач може да поднесе захтев?
                  </Link>
                </li>
              </ul>
            </section>
          </div>
        </div>
      </div>
    </>
  );
}
