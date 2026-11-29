import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export function PartyHeader({ historical = false }: { historical?: boolean }) {
  return (
    <header className="parties-heading">
      <h1>Политичке странке</h1>
      <nav aria-label="Одељци о политичким странкама">
        {[
          {
            href: "/politicke-stranke",
            label: "Активне странке",
            active: !historical,
          },
          {
            href: "/politicke-stranke/istorijske",
            label: "Историјске странке",
            active: historical,
          },
        ].map(({ href, label, active }) => (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={buttonVariants({
              variant: active ? "default" : "outline",
            })}
          >
            {label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
