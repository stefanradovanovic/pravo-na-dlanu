import { ExternalLink, MapPin } from "lucide-react";
import type { HierarchyEntry } from "@/lib/institution-hierarchy";
import { officeMapsUrl } from "@/lib/judicial-place";
import { InstitutionContactDetails } from "../institution-contact-details";
import { OfficePhoto } from "./office-photo";
import type { ReactNode } from "react";

export function OfficeVisitDetails({
  office,
  children,
}: {
  office: HierarchyEntry;
  children?: ReactNode;
}) {
  const { name, seat, contact } = office;
  if (!contact) {
    return (
      <p className="prosecution-caption">
        Контакт за пријем странака није потврђен за ову институцију.
      </p>
    );
  }
  return (
    <section className="judicial-visit" aria-label="Посета и контакт">
      <h3 className="flex items-center gap-2 font-semibold">
        <MapPin size={16} aria-hidden="true" />
        Посета и контакт
      </h3>
      {children ?? <OfficePhoto officeId={office.id} name={name} />}
      <InstitutionContactDetails
        name={name}
        contact={contact}
        renderAddress={(address) => (
          <div className="grid justify-items-start gap-1">
            <span>{address}</span>
            <a
              className="text-link"
              href={officeMapsUrl(name, address, seat)}
              target="_blank"
              rel="noopener noreferrer"
            >
              Отвори на Google мапама{" "}
              <ExternalLink className="inline" size={13} aria-hidden="true" />
              <span className="sr-only"> · {address} · нова картица</span>
            </a>
          </div>
        )}
      />
    </section>
  );
}
