"use client";

import { animate, motion, useDragControls, useMotionValue } from "motion/react";
import { useEffect, useRef } from "react";

export type DrawerSnap = "peek" | "half" | "full";

const SNAPS: DrawerSnap[] = ["peek", "half", "full"];
const HEADER_HEIGHT = 58;
const TAP_SLOP = 6;
const SPRING = { type: "spring", stiffness: 380, damping: 38 } as const;
const NEXT_SNAP: Record<DrawerSnap, DrawerSnap> = { peek: "half", half: "full", full: "peek" };

/** Visible drawer height at each snap point. */
export function drawerHeights(viewportHeight: number): Record<DrawerSnap, number> {
  return {
    peek: 124,
    half: Math.round(viewportHeight * 0.5),
    full: Math.max(320, viewportHeight - 148),
  };
}

export default function MobileDrawer({
  snap,
  onSnap,
  viewportHeight,
  header,
  children,
}: {
  snap: DrawerSnap;
  onSnap: (snap: DrawerSnap) => void;
  viewportHeight: number;
  /** Rendered inside the drag handle area. */
  header: React.ReactNode;
  children: React.ReactNode;
}) {
  const heights = drawerHeights(viewportHeight);
  const controls = useDragControls();
  const pressY = useRef(0);
  const target = heights.full - heights[snap];
  const y = useMotionValue(heights.full - heights.peek);

  useEffect(() => {
    const animation = animate(y, target, SPRING);
    return () => animation.stop();
  }, [y, target]);

  return (
    <motion.section
      aria-label="Stores"
      className="glass fixed inset-x-0 bottom-0 z-30 flex flex-col rounded-t-[26px]"
      style={{ height: heights.full, y }}
      drag="y"
      dragControls={controls}
      dragListener={false}
      dragConstraints={{ top: 0, bottom: heights.full - heights.peek }}
      dragElastic={0.05}
      onDragEnd={(_event, info) => {
        const projected = heights.full - y.get() - info.velocity.y * 0.2;
        let next: DrawerSnap = snap;
        let best = Infinity;
        for (const candidate of SNAPS) {
          const distance = Math.abs(heights[candidate] - projected);
          if (distance < best) {
            best = distance;
            next = candidate;
          }
        }
        // Animate even when the snap is unchanged, so a short drag settles back.
        animate(y, heights.full - heights[next], SPRING);
        if (next !== snap) onSnap(next);
      }}
    >
      <div
        className="flex-none cursor-grab touch-none select-none px-4 pb-2 active:cursor-grabbing"
        style={{ height: HEADER_HEIGHT }}
        onPointerDown={(event) => {
          pressY.current = event.clientY;
          controls.start(event);
        }}
        onClick={(event) => {
          // A drag ends with a click on the handle; only a real tap should cycle the snap.
          if (Math.abs(event.clientY - pressY.current) > TAP_SLOP && event.detail !== 0) return;
          onSnap(NEXT_SNAP[snap]);
        }}
      >
        <button
          type="button"
          aria-label={`Resize the store drawer (now ${snap})`}
          className="mx-auto flex h-[18px] w-24 items-center justify-center rounded-full"
        >
          <span className="h-1 w-10 rounded-full bg-ink-ghost" />
        </button>
        {header}
      </div>
      <div
        className="thin-scrollbar safe-bottom overflow-y-auto overscroll-contain px-3"
        style={{ height: Math.max(0, heights[snap] - HEADER_HEIGHT) }}
      >
        {children}
      </div>
    </motion.section>
  );
}
