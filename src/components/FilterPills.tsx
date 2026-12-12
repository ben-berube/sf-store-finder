"use client";

import { CircleCheck, Clock, DollarSign, LoaderCircle, Navigation } from "lucide-react";
import type { GeoStatus } from "@/hooks/useGeolocation";
import type { SortMode } from "@/lib/pin-view";

export default function FilterPills({
  sort,
  onSort,
  inStockOnly,
  onToggleInStock,
  hood,
  hoods,
  onHood,
  geoStatus,
}: {
  sort: SortMode;
  onSort: (sort: SortMode) => void;
  inStockOnly: boolean;
  onToggleInStock: () => void;
  hood: string | null;
  /** Neighborhoods with verified sightings, busiest first. */
  hoods: Array<{ name: string; count: number }>;
  onHood: (name: string | null) => void;
  geoStatus: GeoStatus;
}) {
  const listed = hood && !hoods.some((entry) => entry.name === hood) ? [{ name: hood, count: 0 }, ...hoods] : hoods;

  return (
    <div className="space-y-2 py-1">
      <div
        className="no-scrollbar -mx-1 flex items-center gap-1.5 overflow-x-auto px-1"
        role="group"
        aria-label="Neighborhood"
      >
        <HoodPill label="All SF" active={hood === null} onClick={() => onHood(null)} />
        {listed.map((entry) => (
          <HoodPill
            key={entry.name}
            label={entry.name}
            count={entry.count}
            active={hood === entry.name}
            onClick={() => onHood(hood === entry.name ? null : entry.name)}
          />
        ))}
      </div>
      <div className="no-scrollbar -mx-1 flex items-center gap-1.5 overflow-x-auto px-1">
        <Pill active={sort === "cheapest"} onClick={() => onSort("cheapest")} label="Cheapest">
          <DollarSign size={13} />
        </Pill>
        <Pill active={inStockOnly} onClick={onToggleInStock} label="In Stock" toggle>
          <CircleCheck size={13} />
        </Pill>
        <Pill active={sort === "freshest"} onClick={() => onSort("freshest")} label="Freshest">
          <Clock size={13} />
        </Pill>
        <Pill active={sort === "nearest"} onClick={() => onSort("nearest")} label="Nearest">
          {geoStatus === "locating" ? (
            <LoaderCircle size={13} className="spin" />
          ) : (
            <Navigation size={13} />
          )}
        </Pill>
      </div>
    </div>
  );
}

function HoodPill({
  label,
  count,
  active,
  onClick,
}: {
  label: string;
  count?: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={
        count === undefined
          ? "Show every neighborhood"
          : `${label}: ${count} verified ${count === 1 ? "sighting" : "sightings"}`
      }
      className="pill flex flex-none items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[11.5px] font-semibold transition-transform active:scale-95"
    >
      {label}
      {count !== undefined && <span className="tnum font-mono text-[10px] font-normal">{count}</span>}
    </button>
  );
}

function Pill({
  active,
  onClick,
  label,
  toggle = false,
  children,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  toggle?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={toggle ? `Only show stores with stock` : `Sort by ${label.toLowerCase()}`}
      className="pill flex min-w-fit flex-1 items-center justify-center gap-1 rounded-full px-2.5 py-1.5 text-[11.5px] font-semibold transition-transform active:scale-95"
    >
      {children}
      {label}
    </button>
  );
}
