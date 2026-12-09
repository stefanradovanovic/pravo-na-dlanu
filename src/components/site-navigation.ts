import { modelsCatalogPath } from "@/lib/assembly-site";
import { authorityMaps } from "@/lib/authority-maps";
import {
  BookOpen,
  Box,
  House,
  Landmark,
  Map,
  Newspaper,
  UsersRound,
  Vote,
} from "lucide-react";

export const mapNavigation = [
  { href: "/institucije/tuzilastva", label: "Мапа тужилаштава" },
  { href: "/institucije/sudovi", label: "Мапа судова Србије" },
  { href: authorityMaps.local.href, label: authorityMaps.local.title },
  {
    href: authorityMaps.provincial.href,
    label: authorityMaps.provincial.title,
  },
] as const;

export const navigationGroups = {
  maps: { label: "Мапе", icon: Map, links: mapNavigation },
  learning: {
    label: "Учење",
    icon: BookOpen,
    links: [
      { href: "/ucenje", label: "Квиз" },
      { href: "/ucenje/recnik", label: "Речник" },
    ],
  },
} as const;

export type NavigationGroup = keyof typeof navigationGroups;

export const siteNavigation = [
  {
    href: "/",
    label: "Почетак",
    icon: House,
    desktop: { label: "Прописи", accessibleLabel: "Истражи право" },
  },
  {
    href: modelsCatalogPath,
    label: "3Д модели",
    icon: Box,
    desktop: { label: "3Д модели", accessibleLabel: "3Д модели" },
  },
  {
    href: "/institucije",
    label: "Институције",
    icon: Landmark,
    desktop: { label: "Институције", accessibleLabel: "Мапе институција" },
  },
  { group: "maps" },
  {
    href: "/izbori",
    label: "Избори",
    icon: Vote,
    desktop: { label: "Избори", accessibleLabel: "Избори" },
  },
  {
    href: "/vesti",
    label: "Вести",
    icon: Newspaper,
    desktop: { label: "Вести", accessibleLabel: "Вести" },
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
  { group: "learning" },
] as const;

export function getCurrentNavigationHref(pathname: string) {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (/^\/(propisi|zakoni)(\/|$)/.test(path)) return "/";
  const links = siteNavigation.flatMap<{ href: string }>((item) =>
    "group" in item ? [...navigationGroups[item.group].links] : [item],
  );
  return links
    .filter(
      ({ href }) =>
        path === href || (href !== "/" && path.startsWith(`${href}/`)),
    )
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
}
