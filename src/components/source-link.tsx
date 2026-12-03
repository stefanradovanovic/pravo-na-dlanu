import type { ComponentProps } from "react";
import { siteOrigin } from "@/lib/social-metadata";

export function SourceLink({ href, ...props }: ComponentProps<"a">) {
  let external = false;
  if (href && /^(?:https?:)?\/\//i.test(href)) {
    try {
      const url = new URL(href, siteOrigin);
      external = url.hostname.replace(/^www\./, "") !== siteOrigin.hostname;
    } catch {
      // Keep the original attributes for malformed addresses.
    }
  }
  return (
    <a
      {...props}
      href={href}
      {...(external && { target: "_blank", rel: "noopener noreferrer" })}
    />
  );
}
