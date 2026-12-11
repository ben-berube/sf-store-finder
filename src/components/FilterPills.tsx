"use client";

import {
  CircleCheck,
  Clock,
  DollarSign,
  LoaderCircle,
  MapPin,
  Navigation,
  X,
} from "lucide-react";
import type { GeoStatus } from "@/hooks/useGeolocation";
import type { SortMode } from "@/lib/pin-view";
import { cx } from "@/lib/utils";

export default function FilterPills({
  sort,
  onSort,
  inStockOnly,
  onToggleInStock,
  hood,
  onClearHood,
  geoStatus,
}: {
  sort: SortMode;
  onSort: (sort: SortMode) => void;
  inStockOnly: boolean;
  onToggleInStock: () => void;
  hood: string | null;
  onClearHood: () => void;
  geoStatus: GeoStatus;
}) {
  return (
    <div className="space-y-1.5 py-1">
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
      {hood && (
        <button
          type="button"
          onClick={onClearHood}
          className="flex max-w-full items-center gap-1.5 rounded-full py-1.5 pl-2.5 pr-2 text-xs font-semibold text-accent"
          style={{
            background: "color-mix(in srgb, var(--accent) 14%, transparent)",
            boxShadow: "inset 0 0 0 1px color-mix(in srgb, var(--accent) 40%, transparent)",
          }}
          aria-label={`Clear neighborhood filter: ${hood}`}
        >
          <MapPin size={13} className="flex-none" />
          <span className="truncate">{hood}</span>
          <X size={13} className="flex-none" />
        </button>
      )}
    </div>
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
      className={cx(
        "flex min-w-fit flex-1 items-center justify-center gap-1 rounded-full px-2.5 py-1.5 text-[11.5px] font-semibold transition-all active:scale-95",
        active ? "text-[#0a0b10]" : "btn-ghost text-ink-dim"
      )}
      style={
        active
          ? {
              background: "var(--accent)",
              boxShadow: "0 0 18px -4px var(--accent), inset 0 1px 0 rgba(255,255,255,0.45)",
            }
          : undefined
      }
    >
      {children}
      {label}
    </button>
  );
}
