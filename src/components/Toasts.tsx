"use client";

import { Check, TriangleAlert } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useState } from "react";

export type ToastTone = "ok" | "error";

interface Toast {
  id: number;
  message: string;
  tone: ToastTone;
}

const LIFETIME_MS = 3600;
let nextId = 1;

export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const push = useCallback((message: string, tone: ToastTone = "ok") => {
    const id = nextId++;
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), LIFETIME_MS);
  }, []);

  return { toasts, push };
}

/** `left` and `top` keep the stack centred over the map, clear of the panels. */
export function Toasts({ toasts, left = 0, top = 14 }: { toasts: Toast[]; left?: number; top?: number }) {
  return (
    <div
      className="pointer-events-none fixed right-0 z-[60] flex flex-col items-center gap-2 px-4"
      style={{ left, top: `calc(env(safe-area-inset-top, 0px) + ${top}px)` }}
      aria-live="polite"
    >
      <AnimatePresence>
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            layout
            initial={{ opacity: 0, y: -16, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 480, damping: 34 }}
            className="flex max-w-full items-center gap-2.5 rounded-full bg-ink py-2.5 pr-4 pl-3 text-[13px] font-medium text-white shadow-float"
          >
            <span
              className="grid h-5 w-5 flex-none place-items-center rounded-full"
              style={{ background: toast.tone === "error" ? "var(--out)" : "var(--in-stock)" }}
            >
              {toast.tone === "error" ? (
                <TriangleAlert size={11} strokeWidth={2.8} />
              ) : (
                <Check size={12} strokeWidth={3} />
              )}
            </span>
            <span className="truncate">{toast.message}</span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
