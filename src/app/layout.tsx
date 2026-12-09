import type { Metadata, Viewport } from "next";
import { SupportBanner } from "@/components/support-banner";
import "@/components/support-banner.css";
import { SiteHeader } from "@/components/site-header";
import { BackToTop } from "@/components/back-to-top";
import { MobileNavigation } from "@/components/mobile-navigation";
import { SiteAnalytics } from "@/components/site-analytics";
import { SitePresence } from "@/components/site-presence";
import { UIAgentBridge } from "@/components/ui/agent-bridge";
import { siteName, siteMetadata } from "@/lib/social-metadata";
import { assemblyViewOnly, mainSiteHref } from "@/lib/assembly-site";
import { initializeTheme } from "@/lib/theme";
import Link from "next/link";
import "./globals.css";
import "./design-tokens.css";
import "./components.css";
import "./site.css";
import "./reading-desk.css";
import "@/components/section-navigation.css";
export const viewport: Viewport = {
  viewportFit: "cover",
};
export const metadata: Metadata = {
  ...siteMetadata(),
  icons: {
    icon: [
      { url: "/favicon.png", sizes: "96x96", type: "image/png" },
      { url: "/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
    shortcut: "/favicon.ico",
  },
  title: {
    default: `${siteName} — Устав, закони и институције Србије`,
    template: `%s | ${siteName}`,
  },
  description:
    "Претражите Устав и законе Србије, прочитајте цео текст прописа и проверите званичне изворе. Упознајте своја права кроз примере из свакодневног живота.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="sr" suppressHydrationWarning>
      <head>
        <script
          id="site-theme-init"
          dangerouslySetInnerHTML={{ __html: initializeTheme }}
        />
      </head>
      <body>
        {process.env.NODE_ENV === "development" && <UIAgentBridge />}
        {!assemblyViewOnly && <SitePresence />}
        <a className="skip-link" href="#main">
          Пређи на садржај
        </a>
        <div id="page-top" aria-hidden="true" />
        <div className="site-masthead">
          <div id="site-support-banner">
            <SupportBanner />
          </div>
          <SiteHeader />
        </div>
        {children}
        <footer className="site-footer">
          <span>© 2026 Право на длану</span>
          <span>Право које разумете. Знање које делите.</span>
          <Link href={mainSiteHref("/o-projektu")}>О збирци и изворима ↗</Link>
          <div id="site-analytics">
            <SiteAnalytics />
          </div>
        </footer>
        <div id="site-top-control">
          <BackToTop />
        </div>
        <MobileNavigation />
      </body>
    </html>
  );
}
