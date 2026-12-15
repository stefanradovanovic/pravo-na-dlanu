import publishedTimeline from "../../content/political-timeline.json";
import { archiveMonths, timelineSchema } from "./timeline-model";
export const timeline = timelineSchema.parse(publishedTimeline);
export const timelineMonths = archiveMonths(timeline);
export type TimelineMonth = (typeof timelineMonths)[number];
export function timelinePath(month: TimelineMonth) {
  return month === timelineMonths[0] ? "/vesti" : `/vesti/${month.month}`;
}
