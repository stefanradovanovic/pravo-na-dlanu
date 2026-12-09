import {
  assemblyModelHref,
  assemblyPath,
  assemblyViewOnly,
  liveAssemblyHref,
} from "./assembly-site";

export const seatHashPrefix = "#sala-3d-mesto-";
export const chamberHash = "#sala-3d";
export const deputyHashPrefix = `${chamberHash}-poslanik-`;
export const centralHallHash = "#centralni-hol";
export const presidentsOfficeHash = "#kabinet-predsednika";

export function deputyCameraHref(memberId: string) {
  return (
    (assemblyViewOnly ? assemblyPath : assemblyModelHref) +
    deputyHashPrefix +
    memberId
  );
}

export function modelDeputyCameraHref(memberId: string) {
  return assemblyModelHref + deputyHashPrefix + memberId;
}

export function liveDeputyCameraHref(memberId: string) {
  return liveAssemblyHref(deputyHashPrefix + memberId);
}

export function assemblyRoomFromHash(hash: string) {
  if (hash === centralHallHash) return "hall";
  if (hash === presidentsOfficeHash) return "office";
  return hash === chamberHash ||
    hash.startsWith(deputyHashPrefix) ||
    hash.startsWith(seatHashPrefix)
    ? "chamber"
    : null;
}
