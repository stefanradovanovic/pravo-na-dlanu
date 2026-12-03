import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
crons.daily(
  "Clean expired voting allowances",
  { hourUTC: 0, minuteUTC: 10 },
  internal.ratings.cleanDailyVoting,
  {},
);
export default crons;
