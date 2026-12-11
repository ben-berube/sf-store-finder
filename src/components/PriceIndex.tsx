"use client";

import { PRICE_BANDS, type PriceIndex as PriceIndexData } from "@/lib/pricing";
import { STATUS_META } from "@/lib/types";
import { cx } from "@/lib/utils";
import { SampleBadge } from "./ui";

interface PriceIndexProps {
  index: PriceIndexData;
  /** What the numbers cover, e.g. "Mission · Cool Mint". */
  scope: string;
  sample: boolean;
  /** Selected price band, if the list is filtered by one. */
  band: number | null;
  onBandChange(band: number | null): void;
  /**
   * `full` is the desktop card, `compact` the one-line sheet header, and
   * `bands` just the price histogram for use beneath a compact header.
   */
  variant?: "full" | "compact" | "bands";
}

function percent(part: number, whole: number): number {
  return whole ? Math.round((part / whole) * 100) : 0;
}

function StockBar({ index, className }: { index: PriceIndexData; className?: string }) {
  const segments = [
    { key: "in_stock", value: index.inStock, color: STATUS_META.in_stock.color },
    { key: "limited", value: index.limited, color: STATUS_META.limited.color },
    { key: "out_of_stock", value: index.out, color: STATUS_META.out_of_stock.color },
    { key: "not_carried", value: index.notCarried, color: "#C9C4BA" },
  ].filter((s) => s.value > 0);

  return (
    <div className={cx("well flex h-2 gap-px overflow-hidden rounded-full", className)}>
      {segments.map((s) => (
        <span
          key={s.key}
          className="h-full transition-[flex-grow] duration-500 ease-out first:rounded-l-full last:rounded-r-full"
          style={{ flexGrow: s.value, background: s.color }}
        />
      ))}
    </div>
  );
}

/**
 * Summary of community reports in scope: the median price band, how the
 * reports spread across bands (tap a bar to filter), and stock on shelves.
 * Derived only from verified sightings; unverified leads never count.
 */
export function PriceIndex({
  index,
  scope,
  sample,
  band,
  onBandChange,
  variant = "full",
}: PriceIndexProps) {
  const inStockShare = percent(index.inStock, index.total);
  const empty = index.total === 0;

  if (variant === "bands") {
    return (
      <section className="card rounded-[18px] px-4 pt-3 pb-3" aria-label="Reported prices">
        <div className="flex items-center justify-between gap-2">
          <span className="label">Reported prices</span>
          <span className="text-[11px] text-ink-3">
            {band === null ? "Tap a bar to filter" : `Showing ${PRICE_BANDS[band].short}`}
          </span>
        </div>
        <Bands index={index} band={band} onBandChange={onBandChange} className="mt-2.5 h-[58px]" wide />
      </section>
    );
  }

  if (variant === "compact") {
    return (
      <div className="flex items-center gap-4">
        <div className="min-w-0 flex-none">
          <div className="label flex items-center gap-1.5">
            Price index
            {sample && <SampleBadge className="!h-4 !px-1 !text-[8px]" />}
          </div>
          <div className="display mt-1 text-[34px] text-ink">{index.median?.short ?? "—"}</div>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <span className="truncate text-[12px] font-medium text-ink-2">{scope}</span>
            <span className="num flex-none text-[12px] text-ink-2">
              {empty ? "No reports" : `${inStockShare}% in stock`}
            </span>
          </div>
          <StockBar index={index} className="mt-2" />
          <div className="mt-1.5 truncate text-[11px] text-ink-3">
            {index.total} verified {index.total === 1 ? "sighting" : "sightings"} · median can
          </div>
        </div>
      </div>
    );
  }

  return (
    <section className="card rounded-[20px] p-4" aria-label="San Francisco price index">
      <div className="flex items-center justify-between gap-2">
        <div className="label truncate">
          SF price index <span className="text-ink-2">· {scope}</span>
        </div>
        {sample && <SampleBadge />}
      </div>

      <div className="mt-3 flex items-end justify-between gap-4">
        <div className="flex-none">
          <div className="display text-[46px] text-ink">{index.median?.short ?? "—"}</div>
          <div className="mt-1.5 text-[11.5px] text-ink-3">
            {index.priced
              ? `median can · ${index.priced} priced`
              : "no prices reported yet"}
          </div>
        </div>
        <Bands
          index={index}
          band={band}
          onBandChange={onBandChange}
          className="h-[68px] flex-1 justify-end"
        />
      </div>

      <div className="hairline my-3.5" />

      <div className="flex items-center gap-3">
        <StockBar index={index} className="flex-1" />
        <span className="num flex-none text-[12px] font-medium text-ink">
          {empty ? "No reports" : `${inStockShare}% in stock`}
        </span>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-x-3.5 gap-y-1 text-[11.5px] text-ink-2">
        <Legend color={STATUS_META.in_stock.color} label="In stock" value={index.inStock} />
        <Legend color={STATUS_META.limited.color} label="Limited" value={index.limited} />
        <Legend color={STATUS_META.out_of_stock.color} label="Out" value={index.out} />
        {index.notCarried > 0 && (
          <Legend color="#C9C4BA" label="Doesn't carry" value={index.notCarried} />
        )}
      </div>
    </section>
  );
}

/** Histogram of reports per price band. Each bar toggles a price filter. */
function Bands({
  index,
  band,
  onBandChange,
  wide,
  className,
}: {
  index: PriceIndexData;
  band: number | null;
  onBandChange(band: number | null): void;
  /** Bars stretch to fill the row instead of keeping a fixed width. */
  wide?: boolean;
  className?: string;
}) {
  const peak = Math.max(1, ...index.counts);
  return (
    <div
      className={cx("flex items-end", wide ? "gap-2" : "gap-[5px]", className)}
      role="group"
      aria-label="Filter by price"
    >
      {PRICE_BANDS.map((b) => {
        const count = index.counts[b.index];
        const selected = band === b.index;
        const dimmed = band !== null && !selected;
        return (
          <button
            key={b.index}
            type="button"
            aria-pressed={selected}
            aria-label={`${b.short}: ${count} ${count === 1 ? "sighting" : "sightings"}`}
            title={`${b.short} · ${count}`}
            disabled={count === 0 && !selected}
            onClick={() => onBandChange(selected ? null : b.index)}
            className={cx(
              "group flex h-full flex-col items-center justify-end gap-1.5 rounded-md outline-offset-2",
              wide ? "flex-1" : "w-[22px]"
            )}
          >
            <span
              className={cx(
                "w-full rounded-[5px] transition-[height,background-color,opacity] duration-500 ease-out",
                count === 0
                  ? "bg-line-strong"
                  : selected
                    ? "bg-accent"
                    : b.index === index.median?.index
                      ? "bg-ink group-hover:bg-accent"
                      : "bg-ink/25 group-hover:bg-accent",
                dimmed && "opacity-40"
              )}
              style={{ height: count === 0 ? 2 : `${Math.max(13, (count / peak) * 68)}%` }}
            />
            <span
              className={cx(
                "num text-[9.5px] leading-none",
                selected ? "font-semibold text-accent-dark" : "text-ink-3"
              )}
            >
              {b.high === null ? `${b.low}+` : b.low}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function Legend({ color, label, value }: { color: string; label: string; value: number }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />
      {label}
      <span className="num text-ink-3">{value}</span>
    </span>
  );
}
