"use client";

import type { CSSProperties } from "react";
import { PRICE_BANDS } from "@/lib/pricing";
import { cx } from "@/lib/utils";

interface PriceDialProps {
  /** Index into PRICE_BANDS, or null when the price wasn't noted. */
  value: number | null;
  onChange(value: number | null): void;
}

const LAST = PRICE_BANDS.length - 1;

/** A weighted slider over the seven price bands, with tap targets beneath. */
export function PriceDial({ value, onChange }: PriceDialProps) {
  const band = value === null ? null : PRICE_BANDS[value];
  const position = value ?? Math.floor(LAST / 2);

  return (
    <div>
      <div className="flex items-end justify-between">
        <div className="flex items-baseline gap-2">
          <span
            className={cx(
              "num text-[34px] leading-none font-semibold tracking-tight transition-colors",
              band ? "text-ink" : "text-ink-3/60"
            )}
          >
            {band?.short ?? "$—"}
          </span>
          <span className="text-[12px] text-ink-3">{band ? "per can" : "slide to set"}</span>
        </div>
        {band && (
          <button
            type="button"
            className="btn btn-ghost btn-sm -mr-2 !text-[12px]"
            onClick={() => onChange(null)}
          >
            Didn&apos;t see a price
          </button>
        )}
      </div>

      <input
        type="range"
        className={cx("dial mt-2", !band && "opacity-70")}
        min={0}
        max={LAST}
        step={1}
        value={position}
        aria-label="Price per can"
        aria-valuetext={band?.short ?? "Not set"}
        style={{ "--fill": band ? `${(position / LAST) * 100}%` : "0%" } as CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerDown={() => {
          if (value === null) onChange(position);
        }}
      />

      <div className="-mx-1 mt-0.5 flex justify-between">
        {PRICE_BANDS.map((b) => (
          <button
            key={b.index}
            type="button"
            tabIndex={-1}
            aria-hidden
            onClick={() => onChange(b.index)}
            className={cx(
              "num w-9 rounded-md py-1 text-center text-[10.5px] transition-colors",
              value === b.index ? "font-semibold text-accent-dark" : "text-ink-3 hover:text-ink"
            )}
          >
            {b.high === null ? `$${b.low}+` : `$${b.low}`}
          </button>
        ))}
      </div>
    </div>
  );
}
