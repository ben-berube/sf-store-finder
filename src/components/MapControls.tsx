"use client";

import { Info, LoaderCircle, LocateFixed, Minus, Plus, Radar, RotateCcw } from "lucide-react";
import type { GeoStatus } from "@/hooks/useGeolocation";
import { PRICE_TIERS } from "@/lib/pricing";
import { cx } from "@/lib/utils";
import { IconButton } from "./ui";

export function MapControls({
  showZoom,
  onZoomIn,
  onZoomOut,
  onLocate,
  onReset,
  geoStatus,
  scoutOn,
  onToggleScout,
  leadCount,
  legendOpen,
  onToggleLegend,
}: {
  showZoom: boolean;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onLocate: () => void;
  onReset: () => void;
  geoStatus: GeoStatus;
  scoutOn: boolean;
  onToggleScout: () => void;
  leadCount: number;
  legendOpen: boolean;
  onToggleLegend: () => void;
}) {
  return (
    <div className="flex flex-col items-end gap-2">
      <div className="glass flex flex-col rounded-full p-1">
        <IconButton
          label={scoutOn ? "Hide unverified leads (Scout Radar)" : "Show unverified leads (Scout Radar)"}
          aria-pressed={scoutOn}
          active={scoutOn}
          onClick={onToggleScout}
          className="relative"
        >
          <Radar size={18} />
          {scoutOn && leadCount > 0 && (
            <span className="tnum absolute -left-1 -top-1 rounded-full border border-dashed border-ink-faint bg-surface px-1 font-mono text-[9px] leading-[14px] text-ink-dim">
              {leadCount > 999 ? "999+" : leadCount}
            </span>
          )}
        </IconButton>
        <IconButton label="Map legend" aria-pressed={legendOpen} active={legendOpen} onClick={onToggleLegend}>
          <Info size={18} />
        </IconButton>
      </div>
      <div className="glass flex flex-col rounded-full p-1">
        {showZoom && (
          <>
            <IconButton label="Zoom in" onClick={onZoomIn}>
              <Plus size={18} />
            </IconButton>
            <IconButton label="Zoom out" onClick={onZoomOut}>
              <Minus size={18} />
            </IconButton>
          </>
        )}
        <IconButton label="Show my location" onClick={onLocate} active={geoStatus === "ready"}>
          {geoStatus === "locating" ? <LoaderCircle size={18} className="spin" /> : <LocateFixed size={18} />}
        </IconButton>
        <IconButton label="Reset view to all of San Francisco" onClick={onReset}>
          <RotateCcw size={16} />
        </IconButton>
      </div>
    </div>
  );
}

export function ScoutToggle({
  on,
  onToggle,
  summary,
  refreshing,
}: {
  on: boolean;
  onToggle: () => void;
  summary: string;
  refreshing: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={onToggle}
      className="glass flex items-center gap-3 rounded-full py-2 pl-3 pr-4 text-left"
    >
      <span
        className={cx(
          "grid h-8 w-8 flex-none place-items-center rounded-full border border-dashed",
          on ? "border-ink-dim text-ink" : "border-ink-ghost text-ink-faint"
        )}
      >
        {refreshing ? <LoaderCircle size={14} className="spin" /> : <Radar size={14} />}
      </span>
      <span className="min-w-0">
        <span className="flex items-center gap-2 text-xs font-semibold text-ink">
          Scout Radar
          <span
            className={cx(
              "relative h-4 w-7 rounded-full transition-colors",
              on ? "bg-accent-fill" : "bg-press shadow-[inset_0_0_0_1px_var(--line-strong)]"
            )}
          >
            <span
              className={cx(
                "absolute top-0.5 h-3 w-3 rounded-full bg-raised shadow-[0_0_0_1px_var(--line-strong),var(--shadow-sm)] transition-all",
                on ? "left-3.5" : "left-0.5"
              )}
            />
          </span>
        </span>
        <span className="block max-w-[340px] truncate text-[11px] text-ink-faint">
          {on ? `${summary} · unverified` : "Unverified leads hidden"}
        </span>
      </span>
    </button>
  );
}

export function Legend({ preview }: { preview: boolean }) {
  return (
    <div className="glass w-[248px] rounded-2xl p-3.5 text-xs text-ink-dim">
      <p className="eyebrow mb-2">Verified sightings</p>
      <ul className="space-y-1.5">
        <LegendRow color="var(--stock-in)" label="In stock" />
        <LegendRow color="var(--stock-low)" label="Running low" />
        <LegendRow color="var(--stock-out)" label="Out of stock" />
        <LegendRow color="var(--stock-none)" label="Doesn't carry (✕)" />
      </ul>
      <p className="mt-2.5">Number = reported price per tin</p>
      <div
        className="mt-1 h-1.5 rounded-full"
        style={{ background: `linear-gradient(90deg, ${PRICE_TIERS.map((tier) => tier.color).join(", ")})` }}
      />
      <div className="tnum mt-0.5 flex justify-between font-mono text-[10px] text-ink-faint">
        <span>$6</span>
        <span>$14+</span>
      </div>
      <p className="mt-2.5 flex items-center gap-2">
        <span className="relative grid h-4 w-4 flex-none place-items-center">
          <span className="absolute inset-0 animate-ping rounded-full border border-stock-in" />
          <span className="h-2 w-2 rounded-full bg-stock-in" />
        </span>
        Pulse = seen on the shelf in the last 24h
      </p>
      {preview && (
        <p className="mt-1.5 flex items-center gap-2">
          <span className="grid h-4 w-4 flex-none place-items-center rounded-full bg-ink text-[8px] font-extrabold text-raised">
            S
          </span>
          Sample preview data, not real
        </p>
      )}
      <div className="hairline my-3" />
      <p className="eyebrow mb-2">Scout radar</p>
      <p className="flex items-start gap-2">
        <span className="mt-0.5 grid h-4 w-4 flex-none place-items-center rounded-full border border-dashed border-ink-dim">
          <span className="h-1 w-1 rounded-full bg-ink-dim" />
        </span>
        Unverified lead: a real store nobody has checked. No stock, flavor or price is known.
      </p>
    </div>
  );
}

function LegendRow({ color, label }: { color: string; label: string }) {
  return (
    <li className="flex items-center gap-2">
      <span
        className="h-3.5 w-3.5 flex-none rounded-full border-2 bg-raised"
        style={{
          borderColor: color,
          boxShadow: `0 0 calc(8px * var(--halo)) color-mix(in srgb, ${color} 60%, transparent)`,
        }}
      />
      {label}
    </li>
  );
}
