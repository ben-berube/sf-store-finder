"use client";

import { CircleAlert, CircleCheck, Info } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type { Toast, ToastKind } from "@/hooks/useToasts";
import { PRICE_TIERS } from "@/lib/pricing";
import { cx } from "@/lib/utils";

const TOAST_ICON: Record<ToastKind, React.ReactNode> = {
  success: <CircleCheck size={16} className="text-stock-in-ink" />,
  error: <CircleAlert size={16} className="text-stock-out-ink" />,
  info: <Info size={16} className="text-accent-ink" />,
};

export function Toasts({
  toasts,
  onDismiss,
  top,
}: {
  toasts: Toast[];
  onDismiss: (id: number) => void;
  /** Pixels from the top of the screen, or null to sit near the bottom. */
  top: number | null;
}) {
  return (
    <div
      className={cx(
        "pointer-events-none fixed inset-x-0 z-[70] flex flex-col items-center gap-2 px-4",
        top === null && "bottom-28"
      )}
      style={top === null ? undefined : { top }}
      role="status"
      aria-live="polite"
    >
      <AnimatePresence>
        {toasts.map((toast) => (
          <motion.button
            key={toast.id}
            type="button"
            layout
            onClick={() => onDismiss(toast.id)}
            initial={{ opacity: 0, y: top === null ? 12 : -12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 460, damping: 34 }}
            className="glass-solid pointer-events-auto flex max-w-[min(440px,100%)] items-center gap-2.5 rounded-full py-2.5 pl-3.5 pr-4 text-left text-[13px] font-medium text-ink"
          >
            <span className="flex-none">{TOAST_ICON[toast.kind]}</span>
            {toast.message}
          </motion.button>
        ))}
      </AnimatePresence>
    </div>
  );
}

const PARTICLES = 22;
const GOLDEN_ANGLE = 2.399963;
const SPARK_COLORS = ["var(--accent)", PRICE_TIERS[0].color, "var(--ink)", "var(--amber)"];

/** A short burst of sparks and a shockwave ring. Render with a changing `key` to replay. */
export function Celebration() {
  return (
    <div className="pointer-events-none fixed inset-0 z-[65] grid place-items-center overflow-hidden" aria-hidden>
      <motion.span
        className="absolute h-40 w-40 rounded-full border-2 border-accent"
        style={{ boxShadow: "0 0 40px 4px var(--accent-glow)" }}
        initial={{ scale: 0.1, opacity: 0.9 }}
        animate={{ scale: 3.4, opacity: 0 }}
        transition={{ duration: 0.9, ease: [0.16, 0.7, 0.3, 1] }}
      />
      {Array.from({ length: PARTICLES }, (_, index) => {
        const angle = index * GOLDEN_ANGLE;
        const distance = 90 + ((index * 53) % 130);
        const size = 4 + (index % 3) * 2;
        return (
          <motion.span
            key={index}
            className="absolute rounded-full"
            style={{
              width: size,
              height: size,
              background: SPARK_COLORS[index % SPARK_COLORS.length],
              boxShadow: `0 0 10px ${SPARK_COLORS[index % SPARK_COLORS.length]}`,
            }}
            initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
            animate={{
              x: Math.cos(angle) * distance,
              y: Math.sin(angle) * distance + 40,
              opacity: 0,
              scale: 0.3,
            }}
            transition={{ duration: 0.85 + (index % 4) * 0.08, ease: [0.1, 0.8, 0.3, 1] }}
          />
        );
      })}
    </div>
  );
}
