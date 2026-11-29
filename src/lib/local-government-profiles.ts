import type { InstitutionContact } from "./institution-directory";

export type LocalPhoto = {
  source: string;
  preview: string;
  width: number;
  height: number;
  focusX?: number;
  caption: string;
  credit: string;
  license?: string;
  licenseUrl?: string;
};

type OfficeContact = {
  phone?: string;
  email?: string;
  address?: string;
  source?: string;
};

export type LocalGovernmentProfile = {
  photo?: LocalPhoto;
  address?: string;
  cabinet?: OfficeContact;
  assembly?: OfficeContact;
  leader?: {
    name: string;
    title: string;
    source: string;
    party?: { name: string; source: string };
    civicGroup?: { name: string; source: string };
    portrait?: LocalPhoto;
  };
};

export const localDirectorySource =
  "https://mduls.gov.rs/registri/lokalne-samouprave-u-srbiji/?script=cir";

export const localProfilesAccessDate = "2026-11-29";

export function localOfficeContact(
  profile: LocalGovernmentProfile,
  office: "cabinet" | "assembly" | "council",
): InstitutionContact | undefined {
  if (!profile.address) return;
  const details = office === "council" ? undefined : profile[office];
  const label =
    office === "assembly" ? "Кабинет председника скупштине" : "Кабинет";
  return {
    addresses: [details?.address ?? profile.address],
    phone: details?.phone ? { number: details.phone, label } : undefined,
    email: details?.email ? { address: details.email, label } : undefined,
    source: details?.source ?? localDirectorySource,
  };
}
