import archive from "../../../../content/assembly-ranking-archive.json";
import { assemblyViewOnly } from "@/lib/assembly-site";
import {
  assemblyRatingPath,
  assemblyVotingPaused,
  type RatingBoardRequest,
  type RatingBoardResponse,
  type RatingRequest,
  type RatingResponse,
} from "../../../../convex/ratingContract";

export const pausedRanking = assemblyVotingPaused ? archive : null;

const siteUrl = process.env.NEXT_PUBLIC_CONVEX_SITE_URL;
const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

export const ratingConfiguration =
  !assemblyViewOnly && !assemblyVotingPaused && siteUrl && siteKey
    ? {
        endpoint: new URL(assemblyRatingPath, siteUrl),
        siteKey,
      }
    : null;

export const ratingNumber = new Intl.NumberFormat("sr-Cyrl-RS");

export function ratingRequest(
  endpoint: URL,
  body: RatingRequest,
  signal?: AbortSignal,
): Promise<RatingResponse>;
export function ratingRequest(
  endpoint: URL,
  body: RatingBoardRequest,
  signal: AbortSignal,
): Promise<RatingBoardResponse>;
export async function ratingRequest(
  endpoint: URL,
  body: RatingRequest | RatingBoardRequest,
  signal?: AbortSignal,
): Promise<RatingResponse | RatingBoardResponse> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  const timeout = window.setTimeout(abort, 15_000);
  signal?.addEventListener("abort", abort, { once: true });
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: controller.signal,
    });
    return await response.json();
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
}

export function openRatingBoardChannel() {
  return typeof BroadcastChannel === "undefined"
    ? null
    : new BroadcastChannel("assembly-rating-board");
}

export function notifyRatingBoard() {
  const channel = openRatingBoardChannel();
  channel?.postMessage("refresh");
  channel?.close();
}
