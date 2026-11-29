import type { InstitutionContact } from "./institution-directory";
import type { InstitutionSource } from "./institution-map";

export type HierarchyEntry = {
  id: string;
  name: string;
  role: string;
  seat: string;
  contact?: InstitutionContact;
  level: string;
  parentId: string | null;
  transitionalNote?: string;
  sources: InstitutionSource[];
};

export type HierarchyConnection = {
  parentId: string;
  childId: string;
  kind:
    | "higher"
    | "conditional"
    | "appellate"
    | "department"
    | "territory"
    | "transfer";
};

export const isTerritorialConnection = ({ kind }: HierarchyConnection) =>
  kind === "territory" || kind === "transfer";
