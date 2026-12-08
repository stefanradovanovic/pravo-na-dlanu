import type { Metadata } from "next";
import Link from "next/link";
import { UIAgentBridge } from "@/components/ui/agent-bridge";
import type { ReactNode } from "react";
import "@fontsource-variable/ibm-plex-sans/wght.css";
import "../../../src/app/design-tokens.css";
import "../../../src/app/components.css";
import "./tour.css";

export const metadata: Metadata = {
  title: {
    default: "3Д модели | Право на длану",
    template: "%s | Право на длану",
  },
  robots: { index: false, follow: false },
};

export default function TourLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="sr-Cyrl">
      <body>
        <header className="tour-header">
          <a href="https://pravonadlanu.com/">Право на длану</a>
          <Link href="/">3Д модели</Link>
        </header>
        <UIAgentBridge />
        {children}
      </body>
    </html>
  );
}
