import type { ReactNode } from "react";
import "./parties.css";

export default function PartiesLayout({ children }: { children: ReactNode }) {
  return <main id="main">{children}</main>;
}
