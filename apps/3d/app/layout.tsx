import type { Metadata } from "next";
import RootLayout, { metadata as mainMetadata } from "@/app/layout";

export { viewport } from "@/app/layout";

export const metadata: Metadata = {
  ...mainMetadata,
  robots: { index: false, follow: false },
};

export default RootLayout;
