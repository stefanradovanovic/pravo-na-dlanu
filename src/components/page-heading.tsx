import type { ReactNode } from "react";

type PageHeadingProps = {
  title: ReactNode;
  description?: ReactNode;
  back?: { href: string; label: string };
};

export function PageHeading({ title, description, back }: PageHeadingProps) {
  return (
    <header className="page-heading">
      {back && (
        <a className="text-link" href={back.href}>
          ← {back.label}
        </a>
      )}
      <h1>{title}</h1>
      {description && <p className="heading-description">{description}</p>}
    </header>
  );
}
