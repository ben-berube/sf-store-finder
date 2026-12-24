"use client";

import { Bird, Zap } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { setAppMode, type AppMode } from "@/lib/bird/mode";
import { NO_TAPS, TAP_GAP_MS, registerTap } from "@/lib/bird/taps";
import { cx } from "@/lib/utils";

const FLIGHT_MS = 950;
const FLOCK = [
  { top: "22%", delay: 0, size: 30 },
  { top: "30%", delay: 0.08, size: 22 },
  { top: "18%", delay: 0.14, size: 18 },
  { top: "38%", delay: 0.2, size: 26 },
  { top: "27%", delay: 0.27, size: 16 },
];

/**
 * The app's sign, with the Easter egg on it: a quick run of taps switches the
 * app to `to`. A hint appears partway through the run, so the trick can be
 * found by playing with the logo but never fires from a stray tap.
 */
export default function SecretSign({
  to,
  className,
  children,
}: {
  to: AppMode;
  className?: string;
  children: ReactNode;
}) {
  const run = useRef(NO_TAPS);
  const [hint, setHint] = useState<{ remaining: number; key: number } | null>(null);
  const [flying, setFlying] = useState(false);

  useEffect(() => {
    if (!hint) return;
    const timer = window.setTimeout(() => setHint(null), TAP_GAP_MS + 150);
    return () => window.clearTimeout(timer);
  }, [hint]);

  useEffect(() => {
    if (!flying) return;
    const timer = window.setTimeout(() => setAppMode(to), FLIGHT_MS);
    return () => window.clearTimeout(timer);
  }, [flying, to]);

  const onTap = () => {
    if (flying) return;
    const result = registerTap(run.current, performance.now());
    run.current = result.run;
    if (result.unlocked) {
      setHint(null);
      setFlying(true);
      navigator.vibrate?.(30);
      return;
    }
    setHint(result.hint ? { remaining: result.remaining, key: Date.now() } : null);
  };

  const Icon = to === "bird" ? Bird : Zap;

  return (
    <span className="relative inline-flex">
      <motion.span
        data-testid={`secret-sign-${to}`}
        onClick={onTap}
        className={cx(
          "cursor-default touch-manipulation select-none [-webkit-touch-callout:none]",
          className,
        )}
        animate={hint ? { rotate: [0, -6, 5, -3, 0] } : { rotate: 0 }}
        transition={{ duration: 0.35 }}
        key={hint?.key ?? "still"}
      >
        {children}
      </motion.span>
      <AnimatePresence>
        {hint && (
          <motion.span
            key="hint"
            role="status"
            className="glass-solid pointer-events-none absolute left-full top-1/2 z-50 ml-2 flex -translate-y-1/2 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold text-ink"
            initial={{ opacity: 0, x: -6, scale: 0.8 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
          >
            <Icon size={12} className="text-accent-ink" />
            {hint.remaining} more
          </motion.span>
        )}
      </AnimatePresence>
      {flying &&
        createPortal(
          <div className="pointer-events-none fixed inset-0 z-[100] overflow-hidden" aria-hidden>
            <motion.div
              className="absolute inset-0 bg-bg"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: FLIGHT_MS / 2000, duration: FLIGHT_MS / 2000 }}
            />
            {FLOCK.map((bird, index) => (
              <motion.span
                key={index}
                className="absolute text-accent-ink"
                style={{ top: bird.top }}
                initial={{ left: "-12%", y: 0 }}
                animate={{ left: "112%", y: [0, -24, 8, -16] }}
                transition={{ duration: FLIGHT_MS / 1000, delay: bird.delay, ease: "easeIn" }}
              >
                <Icon size={bird.size} />
              </motion.span>
            ))}
          </div>,
          document.body,
        )}
    </span>
  );
}
