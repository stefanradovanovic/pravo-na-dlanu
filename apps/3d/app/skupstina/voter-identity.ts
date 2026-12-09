import {
  guestCredential,
  guestCredentialKey,
  readCredential,
} from "@/app/institucije/skupstina/guest-credential";

const migrationKey = "assembly-voter-migrated-v1";
const mainOrigin =
  process.env.NEXT_PUBLIC_ASSEMBLY_VOTING_ORIGIN || "https://pravonadlanu.com";
const validCredential = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
    value,
  );
let preparation: Promise<void> | undefined;

export function prepareVoterIdentity(): Promise<void> {
  try {
    if (
      localStorage.getItem(migrationKey) === "1" &&
      validCredential(readCredential())
    )
      return Promise.resolve();
  } catch {
    return Promise.reject(new Error("Voter storage is unavailable"));
  }
  if (preparation) return preparation;
  preparation = new Promise<void>((resolve, reject) => {
    const frame = document.createElement("iframe");
    const requestId = crypto.randomUUID();
    frame.hidden = true;
    frame.title = "Обнова података о гласању";
    frame.src = new URL("/api/assembly-voter", mainOrigin).href;
    const origin = new URL(mainOrigin).origin;
    function finish(error?: Error) {
      clearTimeout(timeout);
      window.removeEventListener("message", receive);
      frame.remove();
      if (error) reject(error);
      else resolve();
    }
    function receive(event: MessageEvent) {
      if (
        event.source !== frame.contentWindow ||
        event.origin !== origin ||
        event.data?.type !== "assembly-voter-response" ||
        event.data.requestId !== requestId
      )
        return;
      if (!validCredential(event.data.credential))
        return finish(new Error("Voter identity is unavailable"));
      try {
        localStorage.setItem(guestCredentialKey, event.data.credential);
        localStorage.setItem(migrationKey, "1");
        window.dispatchEvent(
          new StorageEvent("storage", { key: guestCredentialKey }),
        );
        finish();
      } catch {
        finish(new Error("Voter storage is unavailable"));
      }
    }
    window.addEventListener("message", receive);
    const timeout = window.setTimeout(
      () => finish(new Error("Voter identity timed out")),
      5000,
    );
    frame.onerror = () => finish(new Error("Voter identity is unavailable"));
    frame.onload = () =>
      frame.contentWindow?.postMessage(
        {
          type: "assembly-voter-request",
          requestId,
          credential: readCredential(),
        },
        origin,
      );
    document.body.append(frame);
  }).then(
    () => {
      preparation = undefined;
    },
    (error) => {
      preparation = undefined;
      throw error;
    },
  );
  return preparation;
}

export const voterCredentialStore = {
  read: readCredential,
  errorMessage: "Подаци о гласању тренутно нису доступни. Покушајте поново.",
  async get() {
    await prepareVoterIdentity();
    return guestCredential();
  },
};
