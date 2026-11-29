import { normalizeCourtSearch } from "./court-search";

export function officeMapsUrl(name: string, address: string, seat: string) {
  const street = address.replace(/\([^)]*\)/g, "").trim();
  const parts = [street];
  const hasPostalLocality = /\b\d{5}\s+\p{L}/u.test(street);
  if (
    !hasPostalLocality &&
    !normalizeCourtSearch(street).includes(normalizeCourtSearch(seat))
  ) {
    parts.push(seat);
  }
  // A named building helps Maps resolve streets without a house number.
  if (/б\.?\s*б\.?/iu.test(street)) parts.unshift(name);
  parts.push("Србија");
  const query = new URLSearchParams({ api: "1", query: parts.join(", ") });
  return `https://www.google.com/maps/search/?${query}`;
}
