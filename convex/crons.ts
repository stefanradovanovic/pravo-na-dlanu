import { publicationCronHours } from "../src/lib/assembly-voting-hours";
import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";
import { assemblyVotingPaused } from "./ratingContract";

const crons = cronJobs();
if (!assemblyVotingPaused) {
  crons.cron(
    "Publish Assembly results",
    "*/10 " + publicationCronHours() + " * * *",
    internal.ratings.publishSnapshot,
    {},
  );
}
crons.daily(
  "Clean expired voting allowances",
  { hourUTC: 0, minuteUTC: 10 },
  internal.ratings.cleanDailyVoting,
  {},
);
export default crons;
