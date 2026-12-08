import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { assemblyModelHref, assemblyModelPath } from "@/lib/assembly-site";

export const metadata = {
  title: "3Д модели",
  description: "Истражите 3Д моделе институција Србије.",
  alternates: { canonical: new URL("/", assemblyModelHref) },
};

export default function ModelsPage() {
  return (
    <main id="main" className="institution-page">
      <h1>3Д модели</h1>
      <ul className="mt-6 grid list-none gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <li>
          <article className="flex h-full flex-col items-start gap-3 rounded-lg border border-border bg-background p-6">
            <h2>Народна скупштина</h2>
            <p>Велика сала, Централни хол и Кабинет председника.</p>
            <Link
              className={buttonVariants({ className: "mt-auto" })}
              href={assemblyModelPath}
            >
              Скупштина у 3Д
            </Link>
          </article>
        </li>
      </ul>
    </main>
  );
}
