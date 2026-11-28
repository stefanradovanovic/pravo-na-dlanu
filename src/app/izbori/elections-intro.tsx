import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

const sections = [
  { id: "archive", href: "/izbori", label: "Ко је победио?" },
  {
    id: "guide",
    href: "/izbori/kako-funkcionisu",
    label: "Како функционишу избори?",
  },
  {
    id: "institutions",
    href: "/izbori/institucije",
    label: "Изборне институције",
  },
] as const;

export function ElectionsIntro({
  active,
}: {
  active: (typeof sections)[number]["id"];
}) {
  return (
    <header className="page-intro elections-intro">
      <h1>Избори</h1>
      <p className="heading-description">
        Историја избора у Србији и пут гласа од листића до резултата.
      </p>
      <nav aria-label="Одељци о изборима" className="elections-entry-points">
        {sections.map(({ id, href, label }) => (
          <Link
            key={id}
            href={href}
            aria-current={id === active ? "page" : undefined}
            className={buttonVariants({
              variant: id === active ? "default" : "outline",
            })}
          >
            {label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
