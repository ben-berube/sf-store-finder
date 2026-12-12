"use client";

import { Radar } from "lucide-react";
import type { GeoStatus } from "@/hooks/useGeolocation";
import type { CandidatesMeta } from "@/lib/candidates";
import { neighborhoodAt } from "@/lib/neighborhoods";
import type { LeadView, PinView, SortMode } from "@/lib/pin-view";
import type { PricePulse as PricePulseData } from "@/lib/pricing";
import type { Pin } from "@/lib/types";
import { cx } from "@/lib/utils";
import FilterPills from "./FilterPills";
import PricePulse from "./PricePulse";
import { LeadList, SightingList } from "./StoreList";

export type BrowseTab = "sightings" | "leads";

export function leadSourceSummary(meta: CandidatesMeta | null, count: number): string {
  if (!meta) return "Loading real SF stores…";
  const stores = `${count} real ${count === 1 ? "store" : "stores"}`;
  switch (meta.status) {
    case "live":
    case "cached":
      return `${stores} · OpenStreetMap`;
    case "stale":
      return `${stores} · cached OpenStreetMap data`;
    case "seed": {
      const partial = meta.sources.some(
        (report) => report.source === "osm" && report.coverage === "partial"
      );
      return `${stores} · bundled OSM snapshot${partial ? " (partial)" : ""}`;
    }
    case "unavailable":
      return "Lead sources are unavailable right now";
    default: {
      const unreachable: never = meta.status;
      return unreachable;
    }
  }
}

export default function BrowsePanel({
  preview,
  pulse,
  pulseOpen,
  onTogglePulse,
  sort,
  onSort,
  inStockOnly,
  onToggleInStock,
  hood,
  hoods,
  onHood,
  geoStatus,
  tab,
  onTab,
  sightings,
  totalSightings,
  leads,
  scoutOn,
  onEnableScout,
  leadsMeta,
  leadsLoading,
  selectedPinId,
  selectedLeadId,
  onSelectPin,
  onSelectLead,
  onPulsePin,
  onClearFilters,
  hasFilters,
  pinsLoading,
  pinsError,
  onRetry,
  now,
}: {
  preview: boolean;
  pulse: PricePulseData;
  pulseOpen: boolean;
  onTogglePulse: () => void;
  sort: SortMode;
  onSort: (sort: SortMode) => void;
  inStockOnly: boolean;
  onToggleInStock: () => void;
  hood: string | null;
  hoods: Array<{ name: string; count: number }>;
  onHood: (name: string | null) => void;
  geoStatus: GeoStatus;
  tab: BrowseTab;
  onTab: (tab: BrowseTab) => void;
  sightings: PinView[];
  totalSightings: number;
  leads: LeadView[];
  scoutOn: boolean;
  onEnableScout: () => void;
  leadsMeta: CandidatesMeta | null;
  leadsLoading: boolean;
  selectedPinId: string | null;
  selectedLeadId: string | null;
  onSelectPin: (view: PinView) => void;
  onSelectLead: (view: LeadView) => void;
  /** Opens a sighting referenced by the price pulse, even if the current filters hide it. */
  onPulsePin: (pin: Pin) => void;
  onClearFilters: () => void;
  hasFilters: boolean;
  pinsLoading: boolean;
  pinsError: string | null;
  onRetry: () => void;
  now: number;
}) {
  return (
    <div className="space-y-3">
      <PricePulse
        pulse={pulse}
        open={pulseOpen}
        onToggle={onTogglePulse}
        sample={preview}
        activeHood={hood}
        onSelectHood={onHood}
        onSelectPin={onPulsePin}
        hoodOf={(pin) => neighborhoodAt(pin.lat, pin.lng)}
      />

      <FilterPills
        sort={sort}
        onSort={onSort}
        inStockOnly={inStockOnly}
        onToggleInStock={onToggleInStock}
        hood={hood}
        hoods={hoods}
        onHood={onHood}
        geoStatus={geoStatus}
      />

      <div className="flex gap-1 rounded-2xl bg-sunk p-1" role="tablist">
        <TabButton active={tab === "sightings"} onClick={() => onTab("sightings")}>
          <span className="h-2 w-2 rounded-full bg-stock-in shadow-[0_0_calc(8px*var(--halo))_var(--stock-in)]" />
          Verified
          <span className="tnum font-mono text-[11px] font-normal">
            {sightings.length}
            {sightings.length !== totalSightings && `/${totalSightings}`}
          </span>
        </TabButton>
        <TabButton active={tab === "leads"} onClick={() => onTab("leads")}>
          <span className="h-2 w-2 rounded-full border border-dashed border-current" />
          Scout leads
          <span className="tnum font-mono text-[11px] font-normal">{scoutOn ? leads.length : "off"}</span>
        </TabButton>
      </div>

      {tab === "sightings" ? (
        pinsError ? (
          <div className="px-2 py-8 text-center">
            <p className="text-sm text-stock-out-ink">Couldn&apos;t load sightings.</p>
            <p className="mt-1 text-xs text-ink-faint">{pinsError}</p>
            <button
              type="button"
              onClick={onRetry}
              className="btn-ghost mt-3 rounded-xl px-4 py-2 text-xs font-semibold"
            >
              Try again
            </button>
          </div>
        ) : (
          <SightingList
            views={sightings}
            selectedId={selectedPinId}
            onSelect={onSelectPin}
            now={now}
            loading={pinsLoading}
            emptyHint={
              hasFilters ? (
                <>
                  No verified sightings match these filters.
                  <button
                    type="button"
                    onClick={onClearFilters}
                    className="mt-2 block w-full font-semibold text-accent-ink"
                  >
                    Clear filters
                  </button>
                </>
              ) : (
                <>
                  No verified sightings yet.
                  <span className="mt-1 block text-xs">
                    Pick a dashed lead on the map, walk in, and report what you see.
                  </span>
                </>
              )
            }
          />
        )
      ) : scoutOn ? (
        <>
          <p className="flex items-start gap-2 px-1 text-[11px] leading-snug text-ink-faint">
            <Radar size={13} className="mt-px flex-none" />
            <span>
              {leadSourceSummary(leadsMeta, leads.length)}. Not checked by anyone yet — no stock,
              flavor or price is known.
            </span>
          </p>
          <LeadList
            views={leads}
            selectedId={selectedLeadId}
            onSelect={onSelectLead}
            loading={leadsLoading}
            emptyHint={
              hood
                ? `No unverified leads in ${hood}.`
                : "No unverified leads available right now."
            }
          />
        </>
      ) : (
        <div className="px-2 py-8 text-center text-sm text-ink-faint">
          Scout Radar is off.
          <button
            type="button"
            onClick={onEnableScout}
            className="mt-2 block w-full font-semibold text-accent-ink"
          >
            Show unverified leads
          </button>
        </div>
      )}
    </div>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cx(
        "flex flex-1 items-center justify-center gap-2 rounded-xl py-2 text-xs font-semibold transition-colors",
        active
          ? "bg-raised text-ink shadow-[inset_0_1px_0_var(--edge),var(--shadow-sm)]"
          : "text-ink-faint hover:text-ink-dim"
      )}
    >
      {children}
    </button>
  );
}
