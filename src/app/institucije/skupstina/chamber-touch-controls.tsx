import { useRef, type PointerEvent } from "react";
import { Button } from "@/components/ui/button";
import type { WalkDirection, WalkVector } from "./chamber-scene";

const directions = [
  { direction: "forward", label: "Напред" },
  { direction: "left", label: "Улево" },
  { direction: "backward", label: "Назад" },
  { direction: "right", label: "Удесно" },
] as const;

export function ChamberTouchControls({
  onSteer,
  onStep,
}: {
  onSteer: (direction?: WalkVector, takeStep?: boolean) => void;
  onStep: (direction: WalkDirection) => void;
}) {
  const thumb = useRef<HTMLSpanElement>(null);
  const gesture = useRef<{
    pointerId: number;
    x: number;
    y: number;
    range: number;
  } | null>(null);

  function steer(event: PointerEvent<HTMLDivElement>, takeStep = false) {
    const current = gesture.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const x = event.clientX - current.x;
    const y = event.clientY - current.y;
    const distance = Math.hypot(x, y);
    const offset = Math.min(distance, current.range);
    const scale = distance ? offset / distance : 0;
    if (thumb.current)
      thumb.current.style.transform = `translate(${x * scale}px, ${y * scale}px)`;
    const deadZone = current.range * 0.13;
    if (offset <= deadZone) {
      onSteer();
    } else {
      const strength = (offset - deadZone) / (current.range - deadZone);
      onSteer(
        [(-y / distance) * strength, (x / distance) * strength],
        takeStep,
      );
    }
  }

  function release(event: PointerEvent<HTMLDivElement>) {
    if (gesture.current?.pointerId !== event.pointerId) return;
    gesture.current = null;
    if (thumb.current) thumb.current.style.transform = "";
    onSteer();
  }

  return (
    <div
      className="assembly-walk-joystick"
      role="group"
      aria-label="Кретање по сали"
      onPointerDown={(event) => {
        if (gesture.current || event.button !== 0) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        event.currentTarget.setPointerCapture(event.pointerId);
        gesture.current = {
          pointerId: event.pointerId,
          x: bounds.left + bounds.width / 2,
          y: bounds.top + bounds.height / 2,
          range: (bounds.width - (thumb.current?.offsetWidth ?? 0)) / 2 - 1,
        };
        steer(event, true);
      }}
      onPointerMove={(event) => steer(event)}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={(event) => {
        if (event.target === event.currentTarget) release(event);
      }}
    >
      {directions.map(({ direction, label }) => (
        <Button
          key={direction}
          data-direction={direction}
          size="icon"
          variant="ghost"
          aria-label={label}
          onClick={(event) => {
            if (event.detail === 0) onStep(direction);
          }}
        >
          <span className="assembly-joystick-mark" aria-hidden="true" />
        </Button>
      ))}
      <span
        className="assembly-joystick-thumb"
        ref={thumb}
        aria-hidden="true"
      />
    </div>
  );
}
