"use client";

import { motion } from "motion/react";
import { useMemo } from "react";
import type { WrappedMonth } from "@/lib/wrapped";

function seeded(seed: number) {
  let state = seed >>> 0 || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** Faint background stars, the same every time for a given seed. */
export function StarDust({ seed, count = 60 }: { seed: number; count?: number }) {
  const stars = useMemo(() => {
    const random = seeded(seed * 7919 + 17);
    return Array.from({ length: count }, (_, index) => ({
      key: index,
      x: random() * 100,
      y: random() * 100,
      r: 0.12 + random() * 0.32,
      delay: random() * 4,
    }));
  }, [seed, count]);
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden>
      {stars.map((star) => (
        <circle
          key={star.key}
          className="star-twinkle"
          cx={star.x}
          cy={star.y}
          r={star.r}
          fill="var(--ink-dim)"
          style={{ animationDelay: `${star.delay}s` }}
        />
      ))}
    </svg>
  );
}

const INSET = 8;
const place = (value: number) => INSET + value * (100 - INSET * 2);

/**
 * One month as a constellation: each star is a store visited that month,
 * placed where it is in the city, colored by the flavor bought there and
 * joined in the order the stores were visited.
 */
export default function Constellation({
  month,
  labels = false,
  animate = true,
  className,
}: {
  month: WrappedMonth;
  labels?: boolean;
  animate?: boolean;
  className?: string;
}) {
  const id = `glow-${month.month}`;
  return (
    <svg viewBox="0 0 100 100" className={className} role="img" aria-label={month.constellation ? `${month.constellation}, ${month.name}` : `${month.name}: no visits`}>
      <defs>
        <filter id={id} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="1.4" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      {month.lines.map(([a, b], index) => {
        const from = month.stars[a];
        const to = month.stars[b];
        return (
          <motion.line
            key={`${a}-${b}`}
            x1={place(from.x)}
            y1={place(from.y)}
            x2={place(to.x)}
            y2={place(to.y)}
            stroke="var(--ink-dim)"
            strokeWidth={0.45}
            strokeLinecap="round"
            strokeOpacity={0.7}
            initial={animate ? { pathLength: 0 } : false}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.7, delay: 0.25 + index * 0.35, ease: "easeInOut" }}
          />
        );
      })}
      {month.stars.map((star, index) => {
        const r = Math.min(4.2, 1.5 + star.visits * 0.7);
        return (
          <motion.g
            key={`${star.store}-${index}`}
            initial={animate ? { opacity: 0, scale: 0.2 } : false}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, delay: 0.1 + index * 0.18 }}
            style={{ transformOrigin: `${place(star.x)}px ${place(star.y)}px` }}
          >
            <circle cx={place(star.x)} cy={place(star.y)} r={r * 2.2} fill={star.color} opacity={0.18} />
            <circle cx={place(star.x)} cy={place(star.y)} r={r} fill={star.color} filter={`url(#${id})`} />
            {labels && (
              <text
                x={place(star.x)}
                y={place(star.y) + (star.y > 0.82 ? -r - 2 : r + 4.2)}
                textAnchor={star.x < 0.2 ? "start" : star.x > 0.8 ? "end" : "middle"}
                fontSize={3}
                fill="var(--ink-dim)"
              >
                {star.store.length > 22 ? `${star.store.slice(0, 21)}…` : star.store}
              </text>
            )}
          </motion.g>
        );
      })}
    </svg>
  );
}
