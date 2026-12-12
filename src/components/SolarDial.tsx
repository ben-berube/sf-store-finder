"use client";

import { ChevronDown, Moon, Sun, SunMoon, Sunrise, Sunset, Undo2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSolar } from "@/hooks/useSolar";
import type { SolarMode } from "@/lib/solar/moment";
import { solar, type SolarView } from "@/lib/solar/store";
import { formatMinutes } from "@/lib/solar/sun";
import { cx } from "@/lib/utils";

const MODES: Array<{ mode: SolarMode; label: string; hint: string; icon: React.ReactNode }> = [
  {
    mode: "auto",
    label: "Auto (SF Sun)",
    hint: "Follow the real sun over San Francisco, minute by minute",
    icon: <SunMoon size={13} className="flex-none" />,
  },
  { mode: "sunlit", label: "Sunlit", hint: "Hold full daylight", icon: <Sun size={13} className="flex-none" /> },
  { mode: "neon", label: "Neon Fog", hint: "Hold late-night radar", icon: <Moon size={13} className="flex-none" /> },
];

const MODE_NAME: Record<SolarMode, string> = { auto: "live", sunlit: "Sunlit", neon: "Neon Fog" };
const DAY_MINUTES = 1440;
const SNAP_MINUTES = 5;
const HOUR_MARKS = [0, 360, 720, 1080, 1440];

/** Minutes past San Francisco midnight that the theme is depicting. */
function depictedMinutes(view: SolarView): number {
  if (view.scrub !== null) return view.scrub;
  switch (view.mode) {
    case "auto":
      return view.nowMinutes;
    case "sunlit":
      return view.noonMinutes;
    case "neon":
      return (view.noonMinutes + DAY_MINUTES / 2) % DAY_MINUTES;
    default: {
      const unreachable: never = view.mode;
      return unreachable;
    }
  }
}

function elevationText(elevation: number): string {
  const degrees = Math.round(Math.abs(elevation));
  return `Sun ${degrees}° ${elevation >= 0 ? "above" : "below"} the horizon`;
}

function ModePills({ view, roomy = false }: { view: SolarView; roomy?: boolean }) {
  return (
    // Equal thirds where they fit; on the narrowest phones each pill keeps the width of its label.
    <div
      className="grid grid-cols-[repeat(3,minmax(max-content,1fr))] gap-1"
      role="radiogroup"
      aria-label="Solar theme mode"
    >
      {MODES.map(({ mode, label, hint, icon }) => (
        <button
          key={mode}
          type="button"
          role="radio"
          aria-checked={view.mode === mode && view.scrub === null}
          title={hint}
          onClick={() => solar.setMode(mode)}
          className={cx(
            "pill flex items-center justify-center gap-1 whitespace-nowrap rounded-full px-1.5 font-semibold transition-transform active:scale-95",
            roomy ? "h-[34px] text-xs" : "py-1.5 text-[11px]"
          )}
        >
          {icon}
          {label}
        </button>
      ))}
    </div>
  );
}

/**
 * The three one-tap modes on their own, for the phone header, where they sit
 * under the dial and stay in reach while its scrubber is closed.
 */
export function SolarModePills() {
  const view = useSolar();
  return <ModePills view={view} roomy />;
}

/** A 0:00–24:00 San Francisco day you can drag through. */
function Scrubber({ view }: { view: SolarView }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const minutes = depictedMinutes(view);

  const minutesAt = (clientX: number): number => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return minutes;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return Math.round((ratio * DAY_MINUTES) / SNAP_MINUTES) * SNAP_MINUTES;
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    const step = event.shiftKey ? 60 : 10;
    let next: number | null = null;
    switch (event.key) {
      case "ArrowLeft":
      case "ArrowDown":
        next = minutes - step;
        break;
      case "ArrowRight":
      case "ArrowUp":
        next = minutes + step;
        break;
      case "PageDown":
        next = minutes - 60;
        break;
      case "PageUp":
        next = minutes + 60;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = DAY_MINUTES;
        break;
      case "Escape":
        if (view.scrub !== null) {
          event.stopPropagation();
          solar.endScrub();
        }
        return;
      default:
        return;
    }
    event.preventDefault();
    solar.scrubTo(next);
  };

  const percent = (value: number) => `${(value / DAY_MINUTES) * 100}%`;

  return (
    <div>
      <div
        ref={trackRef}
        className="dial-track"
        role="slider"
        tabIndex={0}
        aria-label="Time of day in San Francisco"
        aria-valuemin={0}
        aria-valuemax={DAY_MINUTES}
        aria-valuenow={Math.round(minutes)}
        aria-valuetext={`${formatMinutes(minutes)}, ${view.phaseName}`}
        onKeyDown={onKeyDown}
        onPointerDown={(event) => {
          // Without this the browser may start a text selection, and the next
          // drag would then pick that selection up and cancel the pointer.
          event.preventDefault();
          event.currentTarget.focus({ preventScroll: true });
          dragging.current = true;
          event.currentTarget.setPointerCapture(event.pointerId);
          solar.scrubTo(minutesAt(event.clientX));
        }}
        onDragStart={(event) => event.preventDefault()}
        onPointerMove={(event) => {
          if (dragging.current) solar.scrubTo(minutesAt(event.clientX));
        }}
        onPointerUp={() => {
          dragging.current = false;
        }}
        onPointerCancel={() => {
          dragging.current = false;
        }}
      >
        <div className="absolute inset-0 rounded-[inherit]" style={{ background: view.strip.top }} />
        <div
          className="absolute inset-0 rounded-[inherit]"
          style={{
            background: view.strip.bottom,
            maskImage: "linear-gradient(180deg, transparent 15%, #000 95%)",
            WebkitMaskImage: "linear-gradient(180deg, transparent 15%, #000 95%)",
          }}
        />
        {view.scrub !== null && <span className="dial-now" style={{ left: percent(view.nowMinutes) }} />}
        <span className="dial-thumb" style={{ left: percent(minutes) }} />
      </div>

      <div className="tnum relative mt-1.5 h-3 font-mono text-[9.5px] text-ink-faint" aria-hidden>
        {HOUR_MARKS.map((mark, index) => (
          <span
            key={mark}
            className="absolute top-0 whitespace-nowrap"
            style={{
              left: percent(mark),
              transform: `translateX(${index === 0 ? "0" : index === HOUR_MARKS.length - 1 ? "-100%" : "-50%"})`,
            }}
          >
            {formatMinutes(mark).replace(":00", "")}
          </span>
        ))}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-dim">
        {view.sunriseMinutes !== null && (
          <span className="tnum flex items-center gap-1">
            <Sunrise size={12} className="text-amber-ink" /> {formatMinutes(view.sunriseMinutes)}
          </span>
        )}
        {view.sunsetMinutes !== null && (
          <span className="tnum flex items-center gap-1">
            <Sunset size={12} className="text-amber-ink" /> {formatMinutes(view.sunsetMinutes)}
          </span>
        )}
        <span className="tnum">{elevationText(view.elevation)}</span>
      </div>

      {view.scrub !== null && (
        <button
          type="button"
          onClick={() => solar.endScrub()}
          className="btn-ghost mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold"
        >
          <Undo2 size={13} />
          Previewing {formatMinutes(view.scrub)} · back to {MODE_NAME[view.mode]}
        </button>
      )}
    </div>
  );
}

/**
 * The Solar Dial. Shows where San Francisco is in its day, switches between
 * following the real sun and holding daylight or night, and opens into a
 * scrubber for the whole day.
 */
export default function SolarDial({
  compact,
  popoverTop = 0,
}: {
  /** Phone header: a small jewel that opens a floating scrubber. The modes are `SolarModePills`. */
  compact: boolean;
  /** Where the floating panel starts, in pixels from the top of the screen. */
  popoverTop?: number;
}) {
  const view = useSolar();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const status = view.scrub !== null ? "preview" : view.live ? "live" : "held";

  const jewel = (
    <button
      type="button"
      onClick={() => setOpen(!open)}
      aria-expanded={open}
      aria-controls={panelId}
      aria-label={`San Francisco solar theme: ${view.clock}, ${view.phaseName} (${status}). ${open ? "Hide" : "Show"} the time-of-day scrubber`}
      className={cx(
        "group flex min-w-0 items-center gap-2 rounded-full text-left transition-transform active:scale-[0.98]",
        compact ? "btn-ghost flex-none py-1 pl-1 pr-2.5" : "w-full py-0.5 pl-0.5 pr-2"
      )}
    >
      <span className="sky-orb">
        <span className="sky-orb-moon" />
      </span>
      {compact ? (
        <span className="min-w-0 leading-tight">
          <span className="tnum block whitespace-nowrap font-mono text-[10.5px] font-semibold text-ink">
            SF · {view.clock}
          </span>
          <span className="block whitespace-nowrap text-[10.5px] text-ink-dim">{view.phaseName}</span>
        </span>
      ) : (
        <span className="tnum min-w-0 flex-1 truncate font-mono text-[12px] font-semibold text-ink">
          SF · {view.clock} · <span className="text-accent-ink">{view.phaseName}</span>
        </span>
      )}
      {!compact && (
        <span className="flex flex-none items-center gap-1.5 text-[10px] uppercase tracking-[0.14em] text-ink-faint">
          {status === "live" && <span className="h-1.5 w-1.5 rounded-full bg-stock-in" />}
          {status}
        </span>
      )}
      <ChevronDown
        size={14}
        className={cx("flex-none text-ink-faint transition-transform", open && "rotate-180")}
      />
    </button>
  );

  if (compact) {
    return (
      <>
        {jewel}
        {/* The header is frosted glass, which would trap a fixed panel inside it. */}
        {createPortal(
          <AnimatePresence>
            {open && (
              <>
                {/* Starts below the header, so the mode pills there still take a tap. */}
                <motion.div
                  key="solar-dismiss"
                  className="fixed inset-x-0 bottom-0 z-40"
                  style={{ top: popoverTop }}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onPointerDown={() => setOpen(false)}
                />
                <motion.div
                  key="solar-panel"
                  id={panelId}
                  role="group"
                  aria-label="Solar theme"
                  className="glass-solid fixed inset-x-2.5 z-40 rounded-[22px] p-3.5"
                  style={{ top: popoverTop }}
                  initial={{ opacity: 0, y: -8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.98 }}
                  transition={{ duration: 0.16 }}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") setOpen(false);
                  }}
                >
                  <Scrubber view={view} />
                </motion.div>
              </>
            )}
          </AnimatePresence>,
          document.body
        )}
      </>
    );
  }

  return (
    <div className="well space-y-1.5 rounded-[20px] p-1.5">
      {jewel}
      <ModePills view={view} />
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="solar-panel"
            id={panelId}
            className="overflow-hidden"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
          >
            <div className="px-2.5 pb-1.5 pt-2">
              <Scrubber view={view} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
