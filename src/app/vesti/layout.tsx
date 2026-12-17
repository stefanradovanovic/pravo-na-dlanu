import type { Viewport } from "next";

// Let Android Chrome size the comment dialog to the space above the keyboard.
export const viewport: Viewport = {
  interactiveWidget: "resizes-content",
};

export default function NewsLayout({ children }: LayoutProps<"/vesti">) {
  return children;
}
