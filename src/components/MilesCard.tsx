"use client";

import { ChevronDown, Footprints } from "lucide-react";
import { useState } from "react";
import {
  AT_STORE_METERS,
  MAX_WALK_MILES,
  MAX_WALK_MPH,
  formatMiles,
  type MilesSummary,
} from "@/lib/walks";

const WEEKDAY = new Intl.DateTimeFormat("en-US", { weekday: "narrow", timeZone: "UTC" });

/** Miles walked to buy Zyn: today, this week and this year, with how they are measured. */
export default function MilesCard({ miles }: { miles: MilesSummary | null }) {
  const [explain, setExplain] = useState(false);
  const peak = Math.max(0.01, ...(miles?.lastSeven.map((d) => d.miles) ?? [0]));

  return (
    <section className="well rounded-2xl p-3.5" aria-labelledby="miles-heading" data-testid="miles-card">
      <div className="flex items-center gap-2">
        <Footprints size={15} className="text-accent-ink" />
        <h3 id="miles-heading" className="text-sm font-semibold text-ink">
          Miles walked for Zyn
        </h3>
        <span className="ml-auto text-[10.5px] text-ink-faint">estimated</span>
      </div>

      <dl className="mt-3 grid grid-cols-3 gap-2">
        {(
          [
            ["Today", miles?.day],
            ["This week", miles?.week],
            ["This year", miles?.year],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="rounded-xl bg-raised px-2.5 py-2 shadow-[inset_0_0_0_1px_var(--line)]">
            <dt className="eyebrow">{label}</dt>
            <dd className="mt-0.5 flex items-baseline gap-1">
              {value === undefined ? (
                <span className="shimmer block h-6 w-10 rounded" />
              ) : (
                <>
                  <span className="tnum font-mono text-xl font-bold text-ink">{formatMiles(value)}</span>
                  <span className="text-[11px] text-ink-faint">mi</span>
                </>
              )}
            </dd>
          </div>
        ))}
      </dl>

      {miles && (
        <div className="mt-3 flex h-14 items-end gap-1.5" aria-label="Miles walked, last seven days">
          {miles.lastSeven.map((day) => {
            const [y, m, d] = day.day.split("-").map(Number);
            return (
              <div key={day.day} className="flex flex-1 flex-col items-center gap-1" title={`${day.day}: ${day.miles} mi`}>
                <div className="flex h-10 w-full items-end rounded-md bg-hover">
                  <div
                    className="w-full rounded-md bg-accent-fill"
                    style={{ height: `${day.miles > 0 ? Math.max(8, (day.miles / peak) * 100) : 0}%` }}
                  />
                </div>
                <span className="font-mono text-[9px] text-ink-faint">{WEEKDAY.format(new Date(Date.UTC(y, m - 1, d)))}</span>
              </div>
            );
          })}
        </div>
      )}

      <button
        type="button"
        onClick={() => setExplain(!explain)}
        aria-expanded={explain}
        className="mt-3 flex w-full items-center gap-1 text-left text-xs font-semibold text-accent-ink"
      >
        How we measure
        <ChevronDown size={13} className={explain ? "rotate-180 transition-transform" : "transition-transform"} />
      </button>
      {explain && (
        <div className="mt-2 space-y-1.5 text-[11.5px] leading-snug text-ink-dim">
          <p>
            Zap can&apos;t follow you around (no background location on a phone web app), so it measures each
            walk between two moments it does see:
          </p>
          <ol className="list-decimal space-y-1 pl-4">
            <li>
              <strong className="font-semibold text-ink">Trip start:</strong> where you were when Zap first got your
              location (opening the map, the locate button, sorting by nearest), or the last store you visited.
              It stays on this phone.
            </li>
            <li>
              <strong className="font-semibold text-ink">The store:</strong> when you check in or drop a pin while
              you&apos;re at a Zap store (within {AT_STORE_METERS} m).
            </li>
            <li>
              <strong className="font-semibold text-ink">Distance:</strong> the straight line between them × 1.27
              (4/π, the average detour of walking a street grid instead of flying straight).
            </li>
            <li>
              It only counts if the trip started in the last 2 hours, is {MAX_WALK_MILES} mi or less, and works out
              to {MAX_WALK_MPH} mph or slower. Faster means Muni, a car or a bike.
            </li>
          </ol>
          <p>
            Days, weeks (Monday to Sunday) and years follow San Francisco time. Only the miles are saved, never where
            you started.
          </p>
        </div>
      )}
    </section>
  );
}
