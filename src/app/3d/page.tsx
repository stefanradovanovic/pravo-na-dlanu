import { ArrowUpRight } from "lucide-react";
import Image from "next/image";
import { buttonVariants } from "@/components/ui/button";
import { assemblyModelHref, modelsCatalogPath } from "@/lib/assembly-site";
import { siteMetadata } from "@/lib/social-metadata";
import "./catalog.css";

export const metadata = {
  title: "3Д модели",
  description: "Истражите 3Д моделе институција Србије.",
  ...siteMetadata(modelsCatalogPath),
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
            <a
              className="model-card-link"
              href={assemblyModelHref}
              aria-labelledby="assembly-model-title"
              aria-describedby="assembly-model-rooms"
              data-theme="dark"
            >
              <Image
                className="model-card-preview"
                src="/3d/skupstina-preview.webp"
                alt="Поглед са балкона Велике сале Народне скупштине у 3Д моделу"
                width={1440}
                height={810}
                unoptimized
                loading="eager"
              />
              <div className="model-card-content">
                <div>
                  <h2 id="assembly-model-title">Народна скупштина</h2>
                  <p id="assembly-model-rooms" className="heading-description">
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
            </a>
          </article>
        </li>
      </ul>
    </main>
  );
}
