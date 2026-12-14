"use client";

import { Activity, ChevronDown, MapPin, TrendingDown } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { formatDollars, priceTier, type PricePulse as PricePulseData } from "@/lib/pricing";
import type { Pin } from "@/lib/types";
import { cx } from "@/lib/utils";
import { SampleBadge } from "./ui";

const COLLAPSED_ROWS = 3;

export default function PricePulse({
  pulse,
  open,
  onToggle,
  sample,
  activeHood,
  onSelectHood,
  onSelectPin,
  hoodOf,
}: {
  pulse: PricePulseData;
  open: boolean;
  onToggle: () => void;
  /** Figures are computed from sample preview data. */
  sample: boolean;
  activeHood: string | null;
  onSelectHood: (name: string | null) => void;
  onSelectPin: (pin: Pin) => void;
  hoodOf: (pin: Pin) => string | null;
}) {
  const [showAll, setShowAll] = useState(false);
  const ranked = pulse.neighborhoods.filter((hood) => hood.avg !== null);
  const rows = showAll ? ranked : ranked.slice(0, COLLAPSED_ROWS);
  const min = ranked[0]?.avg ?? 0;
  const max = ranked[ranked.length - 1]?.avg ?? 0;
  const cheapest = pulse.cheapest;
  const cheapestTier = cheapest ? priceTier(cheapest.price) : null;

  return (
    <section className="well rounded-2xl">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-3.5 py-3 text-left"
      >
        <span className="grid h-8 w-8 flex-none place-items-center rounded-full bg-hover text-accent-ink">
          <Activity size={15} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="eyebrow block">SF price pulse</span>
          <span className="block truncate text-[13px] text-ink-dim">
            {pulse.avg === null ? (
              "No prices reported yet"
            ) : (
              <>
                <span className="tnum font-mono text-base font-bold text-ink">
                  ~{formatDollars(pulse.avg)}
                </span>{" "}
                citywide avg / tin
              </>
            )}
          </span>
        </span>
        {sample && <SampleBadge compact />}
        <ChevronDown
          size={16}
          className={cx("flex-none text-ink-faint transition-transform", open && "rotate-180")}
        />
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.2, 0.8, 0.2, 1] }}
            className="overflow-hidden"
          >
            <div className="space-y-3 px-3.5 pb-3.5">
              {pulse.avg === null ? (
                <p className="text-xs text-ink-faint">
                  Prices appear here once scouts report them with a sighting.
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={!cheapest}
                      onClick={() => cheapest && onSelectPin(cheapest)}
                      className="btn-ghost rounded-xl p-2.5 text-left"
                    >
                      <span className="eyebrow flex items-center gap-1">
                        <TrendingDown size={11} /> Cheapest spotted
                      </span>
                      {cheapest && cheapestTier ? (
                        <>
                          <span
                            className="tnum mt-1 block font-mono text-sm font-bold"
                            style={{ color: cheapestTier.ink }}
                          >
                            {cheapestTier.range}
                          </span>
                          <span className="block truncate text-xs text-ink">{cheapest.name}</span>
                          <span className="block truncate text-[11px] text-ink-faint">
                            {hoodOf(cheapest) ?? "San Francisco"}
                          </span>
                        </>
                      ) : (
                        <span className="mt-1 block text-xs text-ink-faint">Nothing in stock yet</span>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={!pulse.cheapestNeighborhood}
                      onClick={() =>
                        pulse.cheapestNeighborhood && onSelectHood(pulse.cheapestNeighborhood.name)
                      }
                      className="btn-ghost rounded-xl p-2.5 text-left"
                    >
                      <span className="eyebrow flex items-center gap-1">
                        <MapPin size={11} /> Cheapest hood
                      </span>
                      {pulse.cheapestNeighborhood?.avg != null ? (
                        <>
                          <span className="tnum mt-1 block font-mono text-sm font-bold text-stock-in-ink">
                            ~{formatDollars(pulse.cheapestNeighborhood.avg)}
                          </span>
                          <span className="block truncate text-xs text-ink">
                            {pulse.cheapestNeighborhood.name}
                          </span>
                          <span className="block truncate text-[11px] text-ink-faint">
                            {pulse.cheapestNeighborhood.priced} priced{" "}
                            {pulse.cheapestNeighborhood.priced === 1 ? "sighting" : "sightings"}
                          </span>
                        </>
                      ) : (
                        <span className="mt-1 block text-xs text-ink-faint">Not enough data</span>
                      )}
                    </button>
                  </div>

                  <ul className="space-y-0.5">
                    {rows.map((hood) => {
                      const avg = hood.avg ?? 0;
                      const share = max > min ? (avg - min) / (max - min) : 0;
                      const isActive = hood.name === activeHood;
                      return (
                        <li key={hood.name}>
                          <button
                            type="button"
                            onClick={() => onSelectHood(isActive ? null : hood.name)}
                            aria-pressed={isActive}
                            className={cx(
                              "group flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors",
                              isActive ? "bg-press" : "hover:bg-hover"
                            )}
                          >
                            <span
                              className={cx(
                                "w-[104px] flex-none truncate text-xs",
                                isActive ? "font-semibold text-accent-ink" : "text-ink-dim group-hover:text-ink"
                              )}
                            >
                              {hood.name}
                            </span>
                            <span className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-hover">
                              <span
                                className="absolute inset-y-0 left-0 rounded-full"
                                style={{
                                  width: `${18 + share * 82}%`,
                                  background:
                                    "linear-gradient(90deg, var(--stock-in), color-mix(in srgb, var(--stock-low) " +
                                    Math.round(share * 100) +
                                    "%, var(--stock-in)))",
                                }}
                              />
                            </span>
                            <span className="tnum w-12 flex-none text-right font-mono text-xs text-ink">
                              ~{formatDollars(avg)}
                            </span>
                            <span className="tnum w-4 flex-none text-right font-mono text-[10px] text-ink-faint">
                              {hood.priced}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>

                  {ranked.length > COLLAPSED_ROWS && (
                    <button
                      type="button"
                      onClick={() => setShowAll((value) => !value)}
                      className="text-[11px] font-medium text-ink-dim hover:text-ink"
                    >
                      {showAll ? "Show fewer" : `All ${ranked.length} neighborhoods`}
                    </button>
                  )}

                  <p className="text-[10.5px] leading-snug text-ink-faint">
                    Estimated from the midpoints of {pulse.priced} reported price{" "}
                    {pulse.priced === 1 ? "range" : "ranges"}.
                    {sample && " Sample data — not real prices."}
                  </p>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
