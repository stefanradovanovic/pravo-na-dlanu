import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
crons.daily(
  "Clean expired voting allowances",
  { hourUTC: 0, minuteUTC: 10 },
  internal.ratings.cleanDailyVoting,
  {},
);
crons.daily(
  "Clean expired Hall vote locks",
  { hourUTC: 0, minuteUTC: 20 },
  internal.hallPolls.cleanExpiredLocks,
  {},
);
crons.interval(
  "Recover overdue Hall results",
  { minutes: 1 },
  internal.hallPolls.recoverOverdueRefresh,
  {},
);
export default crons;
