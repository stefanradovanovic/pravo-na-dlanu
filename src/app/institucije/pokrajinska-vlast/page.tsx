import type { Metadata } from "next";
import { authorityMaps } from "@/lib/authority-maps";
import { siteMetadata } from "@/lib/social-metadata";
import { AuthorityPage } from "../lokalne-i-pokrajinske-vlasti/authority-page";

const map = authorityMaps.provincial;
export const metadata: Metadata = {
  ...siteMetadata(map.href),
  title: map.title,
  description: map.description,
};

export default function Page() {
  return <AuthorityPage scope="provincial" />;
}
