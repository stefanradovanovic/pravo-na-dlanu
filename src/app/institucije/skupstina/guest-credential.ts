export const guestCredentialKey = "assembly-rating-guest";

export function readCredential() {
  try {
    return localStorage.getItem(guestCredentialKey);
  } catch {
    return null;
  }
}

export async function guestCredential() {
  function remember() {
    const existing = readCredential();
    if (existing) return existing;
    const credential = crypto.randomUUID();
    localStorage.setItem(guestCredentialKey, credential);
    return credential;
  }
  return navigator.locks
    ? navigator.locks.request(guestCredentialKey, remember)
    : remember();
}
