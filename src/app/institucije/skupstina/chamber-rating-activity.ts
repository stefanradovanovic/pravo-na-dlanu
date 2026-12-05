import { mergeRatingIncreases, type RatingIncrease } from "./deputy-ranking";
import { ratingNumber } from "./rating-client";
import { playArtworkVoteSparks } from "./artwork-vote-sparks";

export type SelectedRatingCard = {
  memberId: string;
  layer: HTMLDivElement;
  covered: boolean;
};
type ScreenPoint = { x: number; y: number };

const holdMs = 2_600;
const exitMs = 250;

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
      notice.points.hidden = total.points === null;
      notice.points.textContent =
        total.points === null ? "" : `+${ratingNumber.format(total.points)}`;
      notice.warning.hidden = !total.warnings;
      notice.warning.textContent =
        total.warnings > 1
          ? `Опомена! ×${ratingNumber.format(total.warnings)}`
          : "Опомена!";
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
