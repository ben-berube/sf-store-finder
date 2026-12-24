"use client";

import { ChevronRight, Radar } from "lucide-react";
import { useState } from "react";
import { categoryLabel } from "@/lib/candidates";
import { FLAVORS, hasFlavor } from "@/lib/flavors";
import type { LeadView, PinView } from "@/lib/pin-view";
import { STOCK_META } from "@/lib/status";
import { cx, formatDistance, timeAgo } from "@/lib/utils";
import { FlavorPuck, SampleBadge, UnverifiedBadge } from "./ui";

const LEAD_PAGE = 40;

export function SightingList({
  views,
  selectedId,
  onSelect,
  now,
  loading,
  emptyHint,
}: {
  views: PinView[];
  selectedId: string | null;
  onSelect: (view: PinView) => void;
  now: number;
  loading: boolean;
  emptyHint: React.ReactNode;
}) {
  if (loading) {
    return (
      <ul className="space-y-2" aria-busy="true">
        {[0, 1, 2, 3].map((index) => (
          <li key={index} className="shimmer h-[84px] rounded-2xl" />
        ))}
      </ul>
    );
  }
  if (views.length === 0) {
    return <div className="px-2 py-8 text-center text-sm text-ink-faint">{emptyHint}</div>;
  }
  return (
    <ul className="flex flex-col gap-2">
      {views.map((view) => (
        <li key={view.pin.id} className="row-skip [contain-intrinsic-size:auto_104px]">
          <SightingCard
            view={view}
            selected={view.pin.id === selectedId}
            onSelect={() => onSelect(view)}
            now={now}
          />
        </li>
      ))}
    </ul>
  );
}

function SightingCard({
  view,
  selected,
  onSelect,
  now,
}: {
  view: PinView;
  selected: boolean;
  onSelect: () => void;
  now: number;
}) {
  const { pin, tier, stock, hood, fresh, distanceMi } = view;
  const meta = STOCK_META[stock];
  const notCarried = stock === "not_carried";
  const flavors = notCarried ? [] : FLAVORS.filter((flavor) => hasFlavor(pin.flavors, flavor));

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={selected}
      className={cx(
        "group relative w-full overflow-hidden rounded-2xl border p-3 pl-4 text-left transition-colors",
        selected
          ? "border-accent-line bg-raised shadow-[0_0_0_3px_var(--accent-ring)]"
          : "border-line bg-raised hover:border-line-strong hover:bg-hover"
      )}
    >
      <span
        className="absolute inset-y-2.5 left-0 w-[3px] rounded-r-full"
        style={{ background: meta.color, boxShadow: `0 0 calc(12px * var(--halo)) ${meta.color}` }}
      />
      <span className="flex items-start gap-2">
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-sm font-semibold text-ink">{pin.name}</span>
            {pin.sample && <SampleBadge compact />}
            {pin.local && (
              <span className="flex-none rounded-full bg-press px-1.5 py-0.5 text-[9px] font-semibold tracking-wider text-ink-dim">
                THIS DEVICE
              </span>
            )}
          </span>
          <span className="mt-0.5 block truncate text-xs text-ink-faint">
            {hood ?? pin.address ?? "San Francisco"}
            {distanceMi !== null && <> · {formatDistance(distanceMi)}</>}
            {pin.scout_handle && <> · by {pin.scout_handle}</>}
          </span>
        </span>
        <span className="flex-none text-right">
          {notCarried ? (
            <span className="font-mono text-xs text-ink-faint">—</span>
          ) : tier ? (
            <span className="tnum font-mono text-sm font-bold" style={{ color: tier.ink }}>
              {tier.range}
            </span>
          ) : (
            <span className="font-mono text-[11px] text-ink-faint">no price</span>
          )}
        </span>
      </span>

      <span className="mt-2.5 flex items-center gap-2">
        <span className="flex items-center gap-1.5 text-[11px] font-semibold" style={{ color: meta.ink }}>
          {fresh && (
            <span className="relative flex h-1.5 w-1.5">
              <span
                className="absolute inset-0 animate-ping rounded-full"
                style={{ background: meta.color }}
              />
              <span className="relative h-1.5 w-1.5 rounded-full" style={{ background: meta.color }} />
            </span>
          )}
          {meta.label}
        </span>
        <span className="text-[11px] text-ink-faint">· {timeAgo(view.verifiedAt, now)}</span>
        <span className="ml-auto flex items-center">
          {flavors.slice(0, 5).map((flavor) => (
            <span key={flavor.id} className="-ml-1.5 first:ml-0" title={flavor.name}>
              <FlavorPuck flavor={flavor} size={20} />
            </span>
          ))}
          {flavors.length > 5 && (
            <span className="ml-1 font-mono text-[10px] text-ink-faint">+{flavors.length - 5}</span>
          )}
        </span>
      </span>
    </button>
  );
}

export function LeadList({
  views,
  selectedId,
  onSelect,
  loading,
  emptyHint,
}: {
  views: LeadView[];
  selectedId: string | null;
  onSelect: (view: LeadView) => void;
  loading: boolean;
  emptyHint: React.ReactNode;
}) {
  const [limit, setLimit] = useState(LEAD_PAGE);

  if (loading) {
    return (
      <ul className="space-y-2" aria-busy="true">
        {[0, 1, 2, 3].map((index) => (
          <li key={index} className="shimmer h-[62px] rounded-2xl" />
        ))}
      </ul>
    );
  }
  if (views.length === 0) {
    return <div className="px-2 py-8 text-center text-sm text-ink-faint">{emptyHint}</div>;
  }
  return (
    <>
      <ul className="flex flex-col gap-2">
        {views.slice(0, limit).map((view) => {
          const selected = view.lead.id === selectedId;
          return (
            <li key={view.lead.id} className="row-skip [contain-intrinsic-size:auto_74px]">
              <button
                type="button"
                onClick={() => onSelect(view)}
                aria-current={selected}
                className={cx(
                  "group flex w-full items-center gap-3 rounded-2xl border border-dashed p-3 text-left transition-colors",
                  selected
                    ? "border-ink-dim bg-press"
                    : "border-ink-ghost bg-transparent hover:border-ink-faint hover:bg-hover"
                )}
              >
                <span className="grid h-8 w-8 flex-none place-items-center rounded-full border border-dashed border-ink-faint text-ink-faint">
                  <Radar size={14} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-ink-dim group-hover:text-ink">
                    {view.lead.name}
                  </span>
                  <span className="block truncate text-xs text-ink-faint">
                    {categoryLabel(view.lead.category)}
                    {view.hood && <> · {view.hood}</>}
                    {view.distanceMi !== null && <> · {formatDistance(view.distanceMi)}</>}
                  </span>
                </span>
                <UnverifiedBadge compact />
                <ChevronRight size={14} className="flex-none text-ink-faint" />
              </button>
            </li>
          );
        })}
      </ul>
      {views.length > limit && (
        <button
          type="button"
          onClick={() => setLimit((value) => value + LEAD_PAGE)}
          className="btn-ghost mt-3 w-full rounded-xl py-2 text-xs font-semibold text-ink-dim"
        >
          Show more ({views.length - limit} left)
        </button>
      )}
    </>
  );
}
