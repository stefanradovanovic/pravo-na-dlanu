import archive from "../../../../content/assembly-ranking-archive.json";
import { assemblyVotingPaused } from "../../../../convex/ratingContract";

export const pausedRanking = assemblyVotingPaused ? archive : null;
export const ratingNumber = new Intl.NumberFormat("sr-Cyrl-RS");
