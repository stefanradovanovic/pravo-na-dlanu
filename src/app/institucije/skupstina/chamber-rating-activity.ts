import { deputyNetPoints, mergeRatingIncreases, type RatingIncrease } from "./deputy-ranking";
import { ratingNumber } from "./rating-display";
import { playArtworkVoteSparks } from "./artwork-vote-sparks";

export type SelectedRatingCard = {
  memberId: string;
  layer: HTMLDivElement;
  covered: boolean;
};
type ScreenPoint = { x: number; y: number };

const holdMs = 2_600;
const exitMs = 250;

export function subtractRatingIncrease(total: RatingIncrease, removed: RatingIncrease) {
  const points = removed.points === null || total.points === null
    ? total.points
    : Math.max(0, total.points - removed.points) || null;
  const warnings = Math.max(0, total.warnings - removed.warnings);
  return points === null && !warnings ? undefined : { ...total, points, warnings };
}

function showAmounts(
  points: HTMLSpanElement,
  warning: HTMLSpanElement,
  total: RatingIncrease,
) {
  points.hidden = total.points === null;
  points.textContent = total.points === null ? "" : `+${ratingNumber.format(total.points)}`;
  warning.hidden = !total.warnings;
  const warningLabel = total.warnings > 1
    ? `Опомена! ×${ratingNumber.format(total.warnings)}`
    : "Опомена!";
  warning.textContent = total.warnings
    ? `${warningLabel} (${ratingNumber.format(deputyNetPoints(0, total.warnings))})`
    : "";
}

export function mountChamberRatingActivity(
  layer: HTMLDivElement,
  redraw: () => void,
) {
  const worldGlows = new Map<string, string>();
  const notices = new Map<
    string,
    {
      target: HTMLDivElement;
      anchor: HTMLDivElement;
      motion: HTMLDivElement;
      points: HTMLSpanElement;
      warning: HTMLSpanElement;
      sparks?: HTMLDivElement;
      total: RatingIncrease;
      timer?: number;
    }
  >();

  function remove(memberId: string) {
    const notice = notices.get(memberId);
    if (!notice) return;
    window.clearTimeout(notice.timer);
    notice.sparks?.remove();
    notice.anchor.remove();
    worldGlows.delete(memberId);
    notices.delete(memberId);
  }

  return {
    worldGlows: worldGlows as ReadonlyMap<string, string>,
    show(increase: RatingIncrease, target = layer) {
      const { memberId } = increase;
      let notice = notices.get(memberId);
      if (notice && (notice.target !== target || !notice.anchor.isConnected)) {
        remove(memberId);
        notice = undefined;
      }
      const total = mergeRatingIncreases(notice?.total, increase);
      if (!notice) {
        const anchor = document.createElement("div");
        anchor.className = "assembly-rating-activity-anchor";
        anchor.hidden = target === layer;
        const motion = document.createElement("div");
        motion.className = "assembly-rating-activity-motion";
        const pointsText = document.createElement("span");
        pointsText.dataset.votePoints = "";
        const warningText = document.createElement("span");
        warningText.dataset.warning = "";
        motion.append(pointsText, warningText);
        anchor.append(motion);
        notice = {
          target,
          anchor,
          motion,
          points: pointsText,
          warning: warningText,
          total,
        };
        notices.set(memberId, notice);
        target.append(anchor);
      }
      window.clearTimeout(notice.timer);
      notice.total = total;
      showAmounts(notice.points, notice.warning, total);
      notice.anchor.dataset.ratingGlow = increase.warnings ? "warning" : "vote";
      if (
        increase.points !== null &&
        target !== layer &&
        target.parentElement
      ) {
        notice.sparks?.remove();
        notice.sparks = playArtworkVoteSparks(target.parentElement);
      }
      if (target === layer)
        worldGlows.set(memberId, getComputedStyle(notice.anchor).color);
      delete notice.motion.dataset.ending;
      const current = notice;
      current.timer = window.setTimeout(() => {
        delete current.anchor.dataset.ratingGlow;
        worldGlows.delete(memberId);
        current.motion.dataset.ending = "";
        if (current.target === layer) redraw();
        current.timer = window.setTimeout(() => remove(memberId), exitMs);
      }, holdMs);
    },
    retract(increase: RatingIncrease) {
      const notice = notices.get(increase.memberId);
      if (!notice) return;
      const remaining = subtractRatingIncrease(notice.total, increase);
      if (!remaining) {
        remove(increase.memberId);
        return;
      }
      notice.total = remaining;
      showAmounts(notice.points, notice.warning, remaining);
      if (increase.points !== null) notice.sparks?.remove();
      if (notice.anchor.dataset.ratingGlow) {
        notice.anchor.dataset.ratingGlow = remaining.warnings ? "warning" : "vote";
        if (notice.target === layer)
          worldGlows.set(increase.memberId, getComputedStyle(notice.anchor).color);
      }
    },
    position(project: (memberId: string) => ScreenPoint | null) {
      for (const [memberId, { anchor, target }] of notices) {
        if (target !== layer) continue;
        const point = project(memberId);
        anchor.hidden = !point;
        if (point)
          anchor.style.transform = `translate(${point.x}px, ${point.y}px)`;
      }
    },
    clear() {
      for (const memberId of notices.keys()) remove(memberId);
    },
  };
}
