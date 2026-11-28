import type { ReactNode } from "react";
import "./elections.css";

export default function ElectionsLayout({ children }: { children: ReactNode }) {
  return <main id="main">{children}</main>;
}
