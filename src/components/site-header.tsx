"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Scale } from "lucide-react";
import { mainSiteHref, navigationPath } from "@/lib/assembly-site";
import { buttonVariants } from "@/components/ui/button";
import { ProjectSupport } from "./project-support";
import { HeaderSearch } from "./header-search";
import { SiteNavigationGroup } from "./site-navigation-group";
import { ThemeToggle } from "./theme-toggle";
import {
  getCurrentNavigationHref,
  navigationGroups,
  siteNavigation,
} from "./site-navigation";

export function SiteHeader() {
  const currentHref = getCurrentNavigationHref(navigationPath(usePathname()));

  return (
    <header className="site-header">
      <Link
        id="site-brand"
        href={mainSiteHref("/")}
        className="brand"
        aria-label="Право на длану — почетна"
      >
        <span className="brand-mark">
          <Scale size={19} aria-hidden="true" />
        </span>
        <span>
          право<span className="brand-light"> на длану</span>
        </span>
      </Link>
      <nav aria-label="Главна навигација">
        {siteNavigation.map((item) => {
          if ("group" in item) {
            const { group } = item;
            const { label, links } = navigationGroups[group];
            return (
              <div key={group}>
                <div id={`site-header-${group}`} className="site-header-group">
                  <SiteNavigationGroup
                    group={group}
                    currentHref={currentHref}
                  />
                </div>
                <noscript>
                  <details className="relative">
                    <summary>{label}</summary>
                    <div className="site-group-popover absolute grid w-max">
                      {links.map((link) => (
                        <a
                          key={link.href}
                          href={mainSiteHref(link.href)}
                          aria-current={
                            currentHref === link.href ? "page" : undefined
                          }
                        >
                          {link.label}
                        </a>
                      ))}
                    </div>
                  </details>
                </noscript>
              </div>
            );
          }
          const { href, desktop } = item;
          const Destination = href === "/vesti" ? "a" : Link;
          return (
            <Destination
              key={href}
              href={mainSiteHref(href)}
              aria-label={desktop.accessibleLabel}
              aria-current={currentHref === href ? "page" : undefined}
            >
              {desktop.label}
            </Destination>
          );
        })}
      </nav>
      <div className="site-header-actions">
        <div id="site-support" className="contents">
          <ProjectSupport />
        </div>
        <div id="site-header-search" className="contents">
          <HeaderSearch />
        </div>
        <div id="site-theme-toggle" className="contents">
          <ThemeToggle />
        </div>
        <button
          type="button"
          popoverTarget="mobile-site-navigation"
          aria-label="Мени"
          className={buttonVariants({
            variant: "ghost",
            size: "icon-sm",
            className: "mobile-navigation-trigger",
          })}
        >
          <Menu size={22} aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}
