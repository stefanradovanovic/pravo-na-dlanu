"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Scale, Search } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { HeaderSearch } from "./header-search";
import { SiteMapsNavigation } from "./site-maps-navigation";
import { ThemeToggle } from "./theme-toggle";
import {
  getCurrentNavigationHref,
  mapNavigation,
  searchNavigationHref,
  siteNavigation,
} from "./site-navigation";

export function SiteHeader() {
  const currentHref = getCurrentNavigationHref(usePathname());
  const selectedHref = currentHref === searchNavigationHref ? "/" : currentHref;

  return (
    <header className="site-header">
      <Link
        id="site-brand"
        href="/"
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
        {siteNavigation
          .filter((link) => "desktop" in link)
          .map((item) => {
            const { href, desktop } = item;
            if ("maps" in item)
              return (
                <div key={href}>
                  <div id="site-header-maps">
                    <SiteMapsNavigation currentHref={selectedHref} />
                  </div>
                  <noscript>
                    <div className="grid">
                      {mapNavigation.map((map) => (
                        <a
                          key={map.href}
                          href={map.href}
                          aria-current={
                            selectedHref === map.href ? "page" : undefined
                          }
                        >
                          {map.label}
                        </a>
                      ))}
                    </div>
                  </noscript>
                </div>
              );
            return (
              <Link
                key={href}
                href={href}
                prefetch={href === "/ucenje/recnik" ? false : undefined}
                aria-label={desktop.accessibleLabel}
                aria-current={selectedHref === href ? "page" : undefined}
              >
                {desktop.label}
              </Link>
            );
          })}
      </nav>
      <div className="site-header-actions">
        <div id="site-header-search" className="contents">
          <HeaderSearch />
        </div>
        <Link
          className={buttonVariants({
            variant: "ghost",
            size: "icon",
            className: "header-search-mobile",
          })}
          href={searchNavigationHref}
          aria-label="Претражи прописе"
        >
          <Search size={21} aria-hidden="true" />
        </Link>
        <div id="site-theme-toggle" className="contents">
          <ThemeToggle />
        </div>
        <button
          type="button"
          popoverTarget="mobile-site-navigation"
          aria-label="Мени"
          className={buttonVariants({
            variant: "ghost",
            size: "icon",
            className: "mobile-navigation-trigger",
          })}
        >
          <Menu size={22} aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}
