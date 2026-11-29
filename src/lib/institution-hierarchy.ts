import type { InstitutionContact } from "./institution-directory";
import type { InstitutionSource } from "./institution-map";
import type { LocalGovernmentProfile } from "./local-government-profiles";

export type HierarchyEntry = {
  id: string;
  name: string;
  role: string;
  seat: string;
  contact?: InstitutionContact;
  searchKeywords?: string;
  paragraphs?: string[];
  placement?: "row" | "below-parent" | "detached";
  subtitle?: string;
  guideKey?: string;
  level: string;
  parentId: string | null;
  transitionalNote?: string;
  sources: InstitutionSource[];
};

export type JudicialRelation =
  | "higher"
  | "conditional"
  | "appellate"
  | "department"
  | "territory"
  | "transfer";
export type PlaceRelation = "elects" | "covers";
export type HierarchyConnection<K extends string = JudicialRelation> = {
  parentId: string;
  childId: string;
  kind: K;
};

export const isTerritorialConnection = ({
  kind,
}: HierarchyConnection<string>) => kind === "territory" || kind === "transfer";

export type MapCopy = {
  title: string;
  subject: string;
  search: string;
  form: string;
  placeholder: string;
  empty: string;
  views: string;
  children: string;
  childHeading?: string;
  columns: readonly string[];
  legend: readonly { kind: string; text: string }[];
  extraConnections?: { label: string; kinds: readonly string[] };
  relationHeadings?: Readonly<
    Partial<Record<string, readonly [incoming: string, outgoing: string]>>
  >;
};

export type HierarchyGuide = {
  title: string;
  sections: { title: string; text: string }[];
  sources: InstitutionSource[];
};

export type HierarchyContent = {
  entries: HierarchyEntry[];
  connections?: HierarchyConnection<string>[];
  copy: MapCopy;
  countLabel: string;
  visitInformation?: boolean;
  localProfiles?: Record<string, LocalGovernmentProfile>;
  guides?: Record<string, HierarchyGuide>;
};
