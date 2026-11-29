import { SectionNavigation } from "@/components/section-navigation";

const links = [
  { id: "active", href: "/politicke-stranke", label: "Активне странке" },
  {
    id: "historical",
    href: "/politicke-stranke/istorijske",
    label: "Историјске странке",
  },
];

export function PartyHeader({ historical = false }: { historical?: boolean }) {
  return (
    <SectionNavigation
      title="Политичке странке"
      label="Одељци о политичким странкама"
      links={links}
      active={historical ? "historical" : "active"}
    />
  );
}
