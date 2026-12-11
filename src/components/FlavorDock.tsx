"use client";

import { motion } from "motion/react";
import { useEffect, useRef } from "react";
import { FLAVORS, NEUTRAL_THEME, type FlavorTheme } from "@/lib/flavors";
import { cx } from "@/lib/utils";
import { Puck } from "./ui";

interface FlavorDockProps {
  active: FlavorTheme | null;
  /** Verified sightings per flavor name within the current scope. */
  counts: Record<string, number>;
  /** Verified sightings in scope, shown on the "All" tin. */
  total: number;
  onChange(flavor: FlavorTheme | null): void;
  className?: string;
}

const SPRING = { type: "spring", stiffness: 520, damping: 26, mass: 0.7 } as const;

/**
 * The flavor selector: a milled aluminum tray of tins. Picking one re-tints
 * the interface and filters the map; the counts update with every filter.
 */
export function FlavorDock({ active, counts, total, onChange, className }: FlavorDockProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const activeId = active?.id ?? NEUTRAL_THEME.id;

  useEffect(() => {
    const el = trackRef.current?.querySelector<HTMLElement>(`[data-flavor="${activeId}"]`);
    el?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }, [activeId]);

  const tins: Array<{ flavor: FlavorTheme; value: FlavorTheme | null; count: number }> = [
    { flavor: NEUTRAL_THEME, value: null, count: total },
    ...FLAVORS.map((flavor) => ({ flavor, value: flavor, count: counts[flavor.name] ?? 0 })),
  ];

  return (
    <div
      className={cx("aluminum relative rounded-[26px]", className)}
      role="toolbar"
      aria-label="Filter by flavor"
    >
      <div
        className="pointer-events-none absolute inset-x-10 -bottom-3 h-6 rounded-full opacity-50 blur-xl"
        style={{ background: "var(--accent)" }}
        aria-hidden
      />
      <div
        ref={trackRef}
        className="no-scrollbar fade-x relative flex gap-0.5 overflow-x-auto px-3 pt-3 pb-2"
      >
        {tins.map(({ flavor, value, count }) => {
          const isActive = flavor.id === activeId;
          return (
            <motion.button
              key={flavor.id}
              type="button"
              data-flavor={flavor.id}
              aria-pressed={isActive}
              aria-label={`${flavor.name}: ${count} verified ${count === 1 ? "sighting" : "sightings"}`}
              onClick={() => onChange(isActive ? null : value)}
              whileTap={{ scale: 0.9 }}
              transition={SPRING}
              className="group flex w-[66px] flex-none flex-col items-center gap-1.5 rounded-2xl pt-1 pb-0.5 outline-offset-0"
            >
              <motion.span
                animate={{ y: isActive ? -3 : 0, scale: isActive ? 1.08 : 1 }}
                whileHover={{ y: isActive ? -3 : -2 }}
                transition={SPRING}
                className="block"
              >
                <Puck flavor={flavor} active={isActive} empty={count === 0 && !isActive} />
              </motion.span>
              <span className="flex flex-col items-center leading-none">
                <span
                  className={cx(
                    "max-w-[64px] truncate text-[10.5px] font-medium tracking-tight transition-colors",
                    isActive ? "text-ink" : "text-ink-2 group-hover:text-ink"
                  )}
                >
                  {flavor.name}
                </span>
                <span
                  className={cx(
                    "num mt-1 text-[10px] transition-colors",
                    isActive ? "font-semibold text-accent-dark" : "text-ink-3"
                  )}
                >
                  {count}
                </span>
              </span>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}
