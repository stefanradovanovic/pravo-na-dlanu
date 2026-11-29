import { SectionNavigation } from "@/components/section-navigation";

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
    <SectionNavigation
      title="Избори"
      description="Историја избора у Србији и пут гласа од листића до резултата."
      label="Одељци о изборима"
      links={sections}
      active={active}
    />
  );
}
