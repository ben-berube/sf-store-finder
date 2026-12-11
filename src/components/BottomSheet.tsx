"use client";

import { animate, motion, useMotionValue } from "motion/react";
import { useEffect, useRef } from "react";
import { clamp, cx } from "@/lib/utils";

export type Snap = "peek" | "half" | "full";

const ORDER: Snap[] = ["peek", "half", "full"];
const SPRING = { type: "spring", stiffness: 420, damping: 40, mass: 0.9 } as const;

interface BottomSheetProps {
  snap: Snap;
  onSnapChange(snap: Snap): void;
  /** Visible height in px at each snap point. */
  heights: Record<Snap, number>;
  /** Always-visible summary; also the drag handle. */
  header: React.ReactNode;
  /** Stays put under the header at every snap point; not part of the drag handle. */
  pinned?: React.ReactNode;
  /** Controls that ride just above the sheet's top edge. */
  floating?: React.ReactNode;
  /** The content scrolls back to the top whenever this changes. */
  scrollKey?: string;
  children: React.ReactNode;
}

/** Mobile bottom sheet with three snap points, dragged by its header. */
export function BottomSheet({
  snap,
  onSnapChange,
  heights,
  header,
  pinned,
  floating,
  scrollKey,
  children,
}: BottomSheetProps) {
  const { peek, full } = heights;
  const target = full - heights[snap];
  const y = useMotionValue(full - peek);
  const drag = useRef<{ pointer: number; y: number; moved: boolean; last: number; t: number; v: number } | null>(
    null
  );

  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controls = animate(y, target, SPRING);
    return () => controls.stop();
  }, [y, target]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [scrollKey]);

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    y.stop();
    drag.current = {
      pointer: event.clientY,
      y: y.get(),
      moved: false,
      last: event.clientY,
      t: event.timeStamp,
      v: 0,
    };
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const delta = event.clientY - d.pointer;
    if (!d.moved && Math.abs(delta) < 6) return;
    d.moved = true;
    const dt = event.timeStamp - d.t;
    if (dt > 0) d.v = 0.7 * d.v + 0.3 * ((event.clientY - d.last) / dt);
    d.last = event.clientY;
    d.t = event.timeStamp;
    y.set(clamp(d.y + delta, -16, full - peek + 24));
  };

  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;

    let next: Snap;
    if (!d.moved) {
      // A tap steps the sheet up, or back down from fully open.
      next = snap === "peek" ? "half" : snap === "half" ? "full" : "half";
    } else {
      const projected = y.get() + d.v * 220;
      next = ORDER.reduce((best, s) =>
        Math.abs(full - heights[s] - projected) < Math.abs(full - heights[best] - projected) ? s : best
      );
    }
    if (next === snap) animate(y, target, SPRING);
    else onSnapChange(next);
  };

  return (
    <motion.div
      className="fixed inset-x-0 bottom-0 z-20"
      style={{ height: full, y }}
      role="region"
      aria-label="Stores"
    >
      {floating && (
        <div
          className={cx(
            "absolute inset-x-0 bottom-full transition-opacity duration-200",
            snap === "full" && "pointer-events-none opacity-0"
          )}
        >
          {floating}
        </div>
      )}

      <div className="porcelain porcelain-solid flex h-full flex-col rounded-t-[28px] !border-b-0">
        <div
          className="flex-none cursor-grab touch-none px-4 pb-3 select-none active:cursor-grabbing"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <div className="flex h-5 items-center justify-center" aria-hidden>
            <span className="h-[5px] w-10 rounded-full bg-ink/15" />
          </div>
          {header}
        </div>

        {pinned && <div className="flex-none px-3 pb-3">{pinned}</div>}

        <div
          ref={scrollRef}
          className={cx(
            "thin-scrollbar min-h-0 flex-1 overscroll-contain px-4",
            snap === "peek" ? "overflow-hidden" : "overflow-y-auto"
          )}
          style={{ paddingBottom: `calc(${full - heights[snap] + 20}px + env(safe-area-inset-bottom, 0px))` }}
        >
          {children}
        </div>
      </div>
    </motion.div>
  );
}
