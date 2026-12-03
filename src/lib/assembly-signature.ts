const algorithm = { name: "ECDSA", namedCurve: "P-256" };
const signing = { name: "ECDSA", hash: "SHA-256" };
function decode(value: string) {
  return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
}
export async function signSnapshot(body: string, privateKey: string) {
  const key = await crypto.subtle.importKey(
    "pkcs8",
    decode(privateKey),
    algorithm,
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    signing,
    key,
    new TextEncoder().encode(body),
  );
  return btoa(String.fromCharCode(...new Uint8Array(signature)));
}
export async function verifySnapshot(
  body: string,
  signature: string,
  publicKey: string,
) {
  const key = await crypto.subtle.importKey(
    "spki",
    decode(publicKey),
    algorithm,
    false,
    ["verify"],
  );
  try {
    return await crypto.subtle.verify(
      signing,
      key,
      decode(signature),
      new TextEncoder().encode(body),
    );
  } catch {
    return false;
  }
}
