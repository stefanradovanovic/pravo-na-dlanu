const storageKey = "assembly-rating-guest";

export function readCredential() {
  try {
    return localStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

export async function guestCredential() {
  function remember() {
    const existing = readCredential();
    if (existing) return existing;
    const credential = crypto.randomUUID();
    localStorage.setItem(storageKey, credential);
    return credential;
  }
  return navigator.locks
    ? navigator.locks.request(storageKey, remember)
    : remember();
}
