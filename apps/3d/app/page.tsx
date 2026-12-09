import { modelsCatalogHref } from "@/lib/assembly-site";

export const metadata = {
  title: "3Д модели",
  alternates: { canonical: modelsCatalogHref },
};

export default function CatalogRedirectPage() {
  return (
    <main id="main" className="institution-page">
      <h1>3Д модели</h1>
      <p>
        <a className="text-link" href={modelsCatalogHref}>
          Сви 3Д модели
        </a>
      </p>
    </main>
  );
}
