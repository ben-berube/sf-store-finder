"use client";

import { LocateFixed, Minus, Plus, Scan } from "lucide-react";
import { UNVERIFIED_LABEL } from "@/lib/candidates";
import { cx } from "@/lib/utils";
import { LeadGlyph } from "./ui";

interface MapControlsProps {
  onZoom(delta: number): void;
  onLocate(): void;
  onReset(): void;
  located: boolean;
  /** Zoom buttons are redundant on touch screens. */
  showZoom: boolean;
  className?: string;
}

export function MapControls({
  onZoom,
  onLocate,
  onReset,
  located,
  showZoom,
  className,
}: MapControlsProps) {
  return (
    <div className={cx("aluminum flex flex-col rounded-[16px] p-1", className)}>
      {showZoom && (
        <>
          <button type="button" className="icon-btn" aria-label="Zoom in" onClick={() => onZoom(1)}>
            <Plus size={18} />
          </button>
          <button type="button" className="icon-btn" aria-label="Zoom out" onClick={() => onZoom(-1)}>
            <Minus size={18} />
          </button>
          <span className="hairline mx-2 my-1" />
        </>
      )}
      <button
        type="button"
        className={cx("icon-btn", located && "!text-[#2577EB]")}
        aria-label="Show my location"
        onClick={onLocate}
      >
        <LocateFixed size={18} />
      </button>
      <button type="button" className="icon-btn" aria-label="Show all of San Francisco" onClick={onReset}>
        <Scan size={17} />
      </button>
    </div>
  );
}

interface MapLegendProps {
  verified: number;
  /** `null` while leads are loading or unavailable. */
  unverified: number | null;
  showLeads: boolean;
  onShowLeadsChange(show: boolean): void;
  className?: string;
}

/** Explains the two tiers of pins and toggles the unverified layer. */
export function MapLegend({
  verified,
  unverified,
  showLeads,
  onShowLeadsChange,
  className,
}: MapLegendProps) {
  return (
    <div className={cx("porcelain flex items-center rounded-full p-1 !shadow-panel", className)}>
      <div className="flex items-center gap-2 py-1.5 pr-3.5 pl-3">
        <span className="grid h-[18px] w-[18px] place-items-center">
          <span className="h-2.5 w-2.5 rounded-full bg-in-stock shadow-[0_0_0_3px_#E4F3EA]" />
        </span>
        <span className="text-[12.5px] font-medium whitespace-nowrap text-ink">Verified sighting</span>
        <span className="num text-[11px] text-ink-3">{verified.toLocaleString()}</span>
      </div>
      <span className="h-5 w-px flex-none bg-line-strong" aria-hidden />
      <button
        type="button"
        role="switch"
        aria-checked={showLeads}
        onClick={() => onShowLeadsChange(!showLeads)}
        className="ml-1 flex items-center gap-2 rounded-full py-1.5 pr-2 pl-2.5 text-left transition-colors hover:bg-ink/[0.05]"
      >
        <LeadGlyph className={cx("transition-opacity", !showLeads && "opacity-40")} />
        <span
          className={cx(
            "text-[12.5px] font-medium whitespace-nowrap transition-colors",
            showLeads ? "text-ink-2" : "text-ink-3"
          )}
        >
          {UNVERIFIED_LABEL}
        </span>
        {unverified !== null && (
          <span className="num text-[11px] text-ink-3">{unverified.toLocaleString()}</span>
        )}
        <span
          className={cx(
            "relative ml-0.5 h-[18px] w-8 flex-none rounded-full transition-colors duration-300",
            showLeads ? "bg-ink" : "bg-ink/20"
          )}
          aria-hidden
        >
          <span
            className={cx(
              "absolute top-0.5 left-0.5 h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform duration-300",
              showLeads && "translate-x-3.5"
            )}
          />
        </span>
      </button>
    </div>
  );
}
