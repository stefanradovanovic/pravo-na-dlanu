import { ChevronDown } from "lucide-react";
import { mainSiteHref } from "@/lib/assembly-site";
import { buttonVariants } from "@/components/ui/button";
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
} from "@/components/ui/navigation-menu";
import { navigationGroups, type NavigationGroup } from "./site-navigation";

export function SiteNavigationGroup({
  group,
  currentHref,
  mobile = false,
}: {
  group: NavigationGroup;
  currentHref?: string;
  mobile?: boolean;
}) {
  const { label, icon: Icon, links } = navigationGroups[group];
  const popoverId = `mobile-site-${group}`;
  const current = links.some(({ href }) => href === currentHref);
  if (!mobile) {
    return (
      <NavigationMenu render={<div />} openOnHover delay={100} closeDelay={140}>
        <NavigationMenuList className="m-0 list-none p-0">
          <NavigationMenuItem value={group}>
            <NavigationMenuTrigger
              data-current={current || undefined}
              className={buttonVariants({
                variant: "ghost",
                size: "sm",
                className: "site-group-trigger",
              })}
            >
              {label}
            </NavigationMenuTrigger>
            <NavigationMenuContent
              align="start"
              sideOffset={4}
              className="site-group-popover"
            >
              <div className="grid">
                {links.map(({ href, label }) => (
                  <NavigationMenuLink
                    key={href}
                    href={mainSiteHref(href)}
                    current={href === currentHref}
                    className={buttonVariants({
                      variant: "ghost",
                      className: "site-group-link",
                    })}
                  >
                    {label}
                  </NavigationMenuLink>
                ))}
              </div>
            </NavigationMenuContent>
          </NavigationMenuItem>
        </NavigationMenuList>
      </NavigationMenu>
    );
  }

  return (
    <>
      <button
        type="button"
        popoverTarget={popoverId}
        data-current={current || undefined}
        className={buttonVariants({
          variant: "ghost",
          className: "mobile-navigation-link",
        })}
      >
        <Icon className="size-5" aria-hidden="true" />
        {label}
        <ChevronDown className="size-4" aria-hidden="true" />
      </button>
      <div id={popoverId} popover="auto" className="site-group-popover">
        <div className="grid">
          {links.map(({ href, label }) => (
            <a
              key={href}
              href={mainSiteHref(href)}
              aria-current={href === currentHref ? "page" : undefined}
              className={buttonVariants({
                variant: "ghost",
                className: "site-group-link",
              })}
            >
              <span>{label}</span>
            </a>
          ))}
        </div>
      </div>
    </>
  );
}
