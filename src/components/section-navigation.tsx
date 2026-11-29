import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

type SectionLink = { id: string; href: string; label: string };

export function SectionNavigation({
  title,
  description,
  label,
  links,
  active,
}: {
  title: string;
  description?: string;
  label: string;
  links: readonly SectionLink[];
  active: string;
}) {
  return (
    <header className="page-intro section-intro">
      <h1>{title}</h1>
      {description && <p className="heading-description">{description}</p>}
      <nav aria-label={label} className="section-links">
        {links.map((link) => (
          <Link
            key={link.id}
            href={link.href}
            aria-current={link.id === active ? "page" : undefined}
            className={buttonVariants({
              variant: link.id === active ? "default" : "outline",
            })}
          >
            {link.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
