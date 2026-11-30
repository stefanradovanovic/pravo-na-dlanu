import { authorityMaps } from "@/lib/authority-maps";
import {
  BookA,
  BookOpen,
  CalendarDays,
  House,
  Landmark,
  Map,
  Search,
  UsersRound,
  Vote,
} from "lucide-react";

export const searchNavigationHref = "/#pretraga";
export const mapNavigation = [
  { href: "/institucije/tuzilastva", label: "Мапа тужилаштава" },
  { href: "/institucije/sudovi", label: "Мапа судова Србије" },
  { href: authorityMaps.local.href, label: authorityMaps.local.title },
  {
    href: authorityMaps.provincial.href,
    label: authorityMaps.provincial.title,
  },
] as const;

export const siteNavigation = [
  {
    href: "/",
    label: "Почетак",
    icon: House,
    desktop: { label: "Прописи", accessibleLabel: "Истражи право" },
  },
  {
    href: "/institucije",
    label: "Институције",
    icon: Landmark,
    desktop: { label: "Институције", accessibleLabel: "Мапе институција" },
  },
  {
    ...mapNavigation[0],
    icon: Map,
    maps: true,
    desktop: { label: "Мапе", accessibleLabel: "Мапе" },
  },
  { href: searchNavigationHref, label: "Претрага", icon: Search },
  {
    href: "/izbori",
    label: "Избори",
    icon: Vote,
    desktop: { label: "Избори", accessibleLabel: "Избори" },
  },
  {
    href: "/hronologija",
    label: "Хронологија",
    icon: CalendarDays,
    desktop: { label: "Хронологија", accessibleLabel: "Хронологија" },
  },
  {
    href: "/politicke-stranke",
    label: "Политичке странке",
    icon: UsersRound,
    desktop: { label: "Странке", accessibleLabel: "Политичке странке" },
  },
  {
    href: "/institucije/skupstina",
    label: "Скупштина",
    icon: UsersRound,
    desktop: { label: "Скупштина", accessibleLabel: "Скупштина" },
  },
  {
    href: "/ucenje",
    label: "Учење",
    icon: BookOpen,
    desktop: { label: "Учење", accessibleLabel: "Учи кроз примере" },
  },
  {
    href: "/ucenje/recnik",
    label: "Речник",
    icon: BookA,
    desktop: { label: "Речник", accessibleLabel: "Речник" },
  },
] as const;

export function getCurrentNavigationHref(pathname: string) {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (/^\/(propisi|zakoni)(\/|$)/.test(path)) return searchNavigationHref;
  const map = mapNavigation.find(({ href }) => href === path);
  if (map) return map.href;

  const matches = siteNavigation.filter(
    ({ href }) =>
      path === href || (href !== "/" && path.startsWith(`${href}/`)),
  );
  return matches.sort((a, b) => b.href.length - a.href.length)[0]?.href;
}
