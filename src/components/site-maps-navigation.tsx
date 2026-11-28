import { ChevronDown, Map } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
} from "@/components/ui/navigation-menu";
import { prosecutionMapNavigation } from "./site-navigation";

export function SiteMapsNavigation({
  current,
  mobile = false,
}: {
  current: boolean;
  mobile?: boolean;
}) {
  if (!mobile) {
    return (
      <NavigationMenu render={<div />} openOnHover delay={100} closeDelay={140}>
        <NavigationMenuList className="m-0 list-none p-0">
          <NavigationMenuItem value="maps">
            <NavigationMenuTrigger
              data-current={current || undefined}
              className={buttonVariants({
                variant: "ghost",
                size: "sm",
                className: "site-maps-trigger",
              })}
            >
              Мапе
              <ChevronDown className="size-4" aria-hidden="true" />
            </NavigationMenuTrigger>
            <NavigationMenuContent
              align="start"
              sideOffset={4}
              className="site-maps-popover"
            >
              <NavigationMenuLink
                href={prosecutionMapNavigation.href}
                current={current}
                className={buttonVariants({
                  variant: "ghost",
                  className: "site-maps-link",
                })}
              >
                {prosecutionMapNavigation.label}
              </NavigationMenuLink>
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
        popoverTarget="mobile-site-maps"
        data-current={current || undefined}
        className={buttonVariants({
          variant: "ghost",
          className: "mobile-navigation-link",
        })}
      >
        <Map className="size-5" aria-hidden="true" />
        Мапе
        <ChevronDown className="size-4" aria-hidden="true" />
      </button>
      <div id="mobile-site-maps" popover="auto" className="site-maps-popover">
        <a
          href={prosecutionMapNavigation.href}
          aria-current={current ? "page" : undefined}
          className={buttonVariants({
            variant: "ghost",
            className: "site-maps-link",
          })}
        >
          <span>{prosecutionMapNavigation.label}</span>
        </a>
      </div>
    </>
  );
}
