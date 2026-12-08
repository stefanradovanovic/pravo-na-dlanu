import { ArrowUpRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { assemblyModelHref, assemblyModelPath } from "@/lib/assembly-site";
import "./catalog.css";

export const metadata = {
  title: "3Д модели",
  description: "Истражите 3Д моделе институција Србије.",
  alternates: { canonical: new URL("/", assemblyModelHref) },
};

export default function ModelsPage() {
  return (
    <main id="main" className="institution-page model-catalog">
      <h1>3Д модели</h1>
      <ul className="model-catalog-list">
        <li>
          <article
            className="model-card"
            aria-labelledby="assembly-model-title"
          >
            <Link
              className="model-card-link"
              href={assemblyModelPath}
              aria-labelledby="assembly-model-title"
              aria-describedby="assembly-model-rooms"
              data-theme="dark"
            >
              <Image
                className="model-card-preview"
                src="/modeli/skupstina-preview.webp"
                alt="Поглед са балкона Велике сале Народне скупштине у 3Д моделу"
                width={1440}
                height={810}
                unoptimized
                loading="eager"
              />
              <div className="model-card-content">
                <div>
                  <h2 id="assembly-model-title">Народна скупштина</h2>
                  <p id="assembly-model-rooms">
                    Велика сала, Централни хол и Кабинет председника.
                  </p>
                </div>
                <ArrowUpRight aria-hidden="true" />
              </div>
              <span className="model-card-enter" aria-hidden="true">
                <span
                  className={buttonVariants({
                    variant: "secondary",
                    className: "model-card-enter-button",
                  })}
                >
                  Уђи у скупштину
                </span>
              </span>
            </Link>
          </article>
        </li>
      </ul>
    </main>
  );
}
