import Link from "next/link";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import { getRegistry } from "@/lib/registry";
import { siteMetadata } from "@/lib/social-metadata";

export const metadata = {
  ...siteMetadata("/o-projektu"),
  title: "Обухват, извори и актуелност",
  description:
    "Шта збирка обухвата, како преузимамо прописе из ПИС-а и како приказујемо верзије, изворе и примере за учење.",
};
export default function AboutPage() {
  const { report, records } = getRegistry();
  const full = records.filter((r) => r.textStatus === "complete").length;
  const pdf = records.filter((r) => r.textStatus === "source-only").length;
  return (
    <main id="main" className="about-page">
      <Link className="back-link" href="/">
        <ArrowLeft size={16} /> Назад на истраживање
      </Link>
      <div className="eyebrow">ПРОВЕРЉИВИ ИЗВОРИ · ЈАСАН ОБУХВАТ</div>
      <h1>
        Шта наша збирка
        <br />
        заиста садржи?
      </h1>
      <p className="about-lead heading-description">
        Право на длану је независан едукативни пројекат. Каталог и текстове
        преузимамо искључиво из Правно-информационог система Републике Србије
        (ПИС), а сваки пропис приказујемо као један документ.
      </p>
      <div className="coverage-stats">
        <div>
          <strong>{records.length.toLocaleString("sr-RS")}</strong>
          <span>записа у каталогу</span>
        </div>
        <div>
          <strong>{full.toLocaleString("sr-RS")}</strong>
          <span>докумената читљивих у апликацији</span>
        </div>
        <div>
          <strong>{pdf.toLocaleString("sr-RS")}</strong>
          <span>записа без локалног пуног текста</span>
        </div>
      </div>
      <section>
        <h2>Обухват каталога</h2>
        <p>
          Преузимају се сви записи које регистар класификује као „Закон” или
          „Устав” у актуелном републичком и просветном регистру ПИС-а. Збирка
          обухвата и Пословник Народне скупштине. Регистар међународних уговора
          и историјска архива службених гласила нису укључени. Последњи попис
          вратио је {report.catalogRows.toLocaleString("sr-RS")} записа;
          идентификовано је{" "}
          {report.expectedUniqueRecords.toLocaleString("sr-RS")} јединствених
          докумената. Обједињено је {report.mergedSourceRecords} поновљених
          записа. Друге врсте прописа нису систематски обухваћене; пратимо
          класификацију ПИС-а, која садржи и поједине пратеће акте о Уставу.
        </p>
        <p>
          Година објављивања није критеријум за искључивање: старији закон може
          и даље важити. ПИС у актуелном регистру задржава и акте који нису
          формално укинути, уз своје напомене. Присуство у каталогу зато није
          наша потврда да се свака одредба примењује данас. Рок почетка примене,
          прелазне одредбе и правни статус проверавају се у самом акту и извору.
        </p>
        <p>
          Области и уже групе долазе из регистра. Мапа приказује категоризацију,
          а не све правне везе, надређеност или зависност међу прописима.
        </p>
      </section>
      <section>
        <h2>Цео текст у једном документу</h2>
        <p>
          За HTML записе преузима се цело тело документа и чува у једној
          Markdown датотеци, заједно са напоменама и табелама. Чланови су део
          тог документа и немају засебне картице или чворове. Спољни прилози,
          повезани документи и слике остају на изворним адресама; њихов садржај
          није засебно архивиран.
        </p>
        <p>
          Претрага обухвата свих {full.toLocaleString("sr-RS")} потпуних
          текстова. Када је пропис преписан из службеног гласила, уз текст
          наводимо издање и странице.
        </p>
        {pdf > 0 && (
          <p>
            За још {pdf.toLocaleString("sr-RS")} записа није објављен локални
            пуни документ. Ти записи су означени као непотпуни и садрже линк ка
            ПИС-у. Укупан број у каталогу не означава потпун обухват читљивих
            докумената.
          </p>
        )}
      </section>
      <section>
        <h2>Актуелност и исправност извора</h2>
        <p>
          Последњи циклус преузимања завршен је{" "}
          {new Date(report.finishedAt).toLocaleString("sr-RS", {
            timeZone: "Europe/Belgrade",
          })}{" "}
          по српском времену. Сваки документ има сопствени датум преузимања,
          изворну објаву, идентификатор регистра, званични линк и SHA-256 отисак
          преузетог одговора. Датум приступа извору не представља стручну правну
          верификацију.
        </p>
        <p>
          Проверава се да збир резултата свих категорија одговара укупном броју
          који враћа регистар. Непозната грешка преузимања спречава објављивање
          новог снимка. Познате грешке ПИС-а су посебно означене и њихов
          погрешан текст се не објављује. Идентични идентификатори обједињују се
          пре уписа; исти текст и исти наслов додатно се проверавају. Различити
          закони из истог PDF броја службеног гласила нису дупликати.
        </p>
        <p>
          Репозиторијум садржи дневни поступак освежавања из званичног извора.
          Актуелност објављеног сајта зависи од успешног освежавања и поновне
          изградње сајта; проверите приказани датум. Објашњења и примери се не
          мењају аутоматски са текстовима закона.
        </p>
        <div className="sources-list">
          <a
            href="https://www.pravno-informacioni-sistem.rs/reg-search"
            target="_blank"
            rel="noreferrer"
          >
            <div>
              <strong>Званични регистар прописа</strong>
              <p>Правно-информациони систем Републике Србије</p>
            </div>
            <ArrowUpRight size={18} />
          </a>
          <a
            href="https://fp.pravno-informacioni-sistem.rs/StaticPageFiles/Help_REG.html"
            target="_blank"
            rel="noreferrer"
          >
            <div>
              <strong>Упутство о садржају и организацији регистра</strong>
              <p>Обухват, збирке, текстови и напомене извора</p>
            </div>
            <ArrowUpRight size={18} />
          </a>
        </div>
      </section>
      <section>
        <h2>Објашњења и примери</h2>
        <p>
          Измишљени примери служе учењу, поједностављују чињенице и не
          представљају судске одлуке или правни савет. Они су машински
          припремљени уреднички нацрти који још нису прошли стручну правну
          рецензију. За примену прописа на конкретан случај потребни су цео
          важећи текст, околности случаја и одговарајућа стручна помоћ.
        </p>
      </section>
      <section id="portreti-kabineta">
        <h2>Портрети у Кабинету председника</h2>
        <p>
          Фотографије су исечене, скалиране и приказане без позадине.
        </p>
        <ul>
          <li>Богољуб Карић. Фотографија достављена за пројекат.</li>
          <li>
            Ивица Дачић, 2023. © European Union / Xavier Lejeune.{" "}
            <a
              className="text-link"
              href="https://commons.wikimedia.org/wiki/File:Ivica_Da%C4%8Di%C4%87_(cropped).jpg"
            >
              Изворна фотографија
            </a>
            {" · "}
            <a className="text-link" href="https://creativecommons.org/licenses/by/4.0/">
              CC BY 4.0
            </a>
          </li>
          <li>
            Зорана Михајловић, 2014. Фотографија Safoleto.{" "}
            <a
              className="text-link"
              href="https://commons.wikimedia.org/wiki/File:Prof_dr_Zorana_Mihajlovic_(cropped).JPG"
            >
              Изворна фотографија
            </a>
            {" · "}
            <a className="text-link" href="https://creativecommons.org/licenses/by-sa/3.0/">
              CC BY-SA 3.0
            </a>
          </li>
          <li>
            Бранимир Несторовић. Фотографија са сајта Покрета „Ми — снага народа“,
            објављена уз дозволу.{" "}
            <a
              className="text-link"
              href="https://mi-snaganaroda.rs/o-nama/struktura/predsednik/"
            >
              Изворна фотографија
            </a>
          </li>
        </ul>
      </section>
      <section>
        <h2>Отворен пројекат</h2>
        <p>
          Апликацију је развио{" "}
          <a className="text-link" href="https://stefanradovanovic.com/">
            Стефан Радовановић
          </a>
          .
        </p>
        <p>
          Next.js, shadcn/ui и Markdown, без базе и CMS-а. Исправке треба да
          садрже извор, публикацију и опис разлике. Изворни код и извештај о
          обухвату доступни су у репозиторијуму.
        </p>
        <a
          className="text-link"
          href="https://github.com/stefanradovanovic/pravo-na-dlanu"
          target="_blank"
          rel="noreferrer"
        >
          Погледајте репозиторијум <ArrowUpRight size={16} />
        </a>
      </section>
    </main>
  );
}
