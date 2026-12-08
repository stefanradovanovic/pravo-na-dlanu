import { buttonVariants } from "@/components/ui/button";
import { mainSiteHref, navigationPath } from "@/lib/assembly-site";
import { getCurrentNavigationHref, siteNavigation } from "./site-navigation";
import { SiteNavigationGroup } from "./site-navigation-group";

/** Also rendered directly into standalone laws, where there is no Next router. */
export function MobileNavigationLinks({ pathname }: { pathname: string }) {
  const selectedHref = getCurrentNavigationHref(navigationPath(pathname));

  return (
    <nav
      id="mobile-site-navigation"
      popover="auto"
      className="mobile-navigation"
      aria-label="Главна навигација"
    >
      {siteNavigation.map((item) => {
        if ("group" in item)
          return (
            <SiteNavigationGroup
              key={item.group}
              group={item.group}
              currentHref={selectedHref}
              mobile
            />
          );
        const { href, label, icon: Icon } = item;
        return (
          // Ordinary links keep every destination usable in standalone laws and without JavaScript.
          <a
            key={href}
            href={mainSiteHref(href)}
            aria-current={selectedHref === href ? "page" : undefined}
            className={buttonVariants({
              variant: "ghost",
              className: "mobile-navigation-link",
            })}
          >
            <Icon className="size-5" aria-hidden="true" />
            <span>{label}</span>
          </a>
        );
      })}
    </nav>
  );
}
