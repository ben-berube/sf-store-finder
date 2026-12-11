"use client";

import { BadgeDollarSign, PackageCheck, Sparkles, X } from "lucide-react";
import type { QuickFilter } from "@/lib/filters";
import type { Neighborhood } from "@/lib/neighborhoods";
import { cx } from "@/lib/utils";

export interface HoodPill {
  hood: Neighborhood;
  /** Verified sightings inside the neighborhood. */
  count: number;
}

interface FilterBarProps {
  quick: QuickFilter | null;
  inStockOnly: boolean;
  /** "you" when a location is shared, otherwise the map centre is used. */
  nearLabel: string;
  hood: Neighborhood | null;
  pills: HoodPill[];
  onQuickChange(quick: QuickFilter | null): void;
  onInStockOnlyChange(value: boolean): void;
  onHoodChange(hood: Neighborhood | null): void;
}

/** Quick filters and neighborhood pills. */
export function FilterBar({
  quick,
  inStockOnly,
  nearLabel,
  hood,
  pills,
  onQuickChange,
  onInStockOnlyChange,
  onHoodChange,
}: FilterBarProps) {
  const selectedMissing = hood && !pills.some((p) => p.hood.id === hood.id);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-1" role="group" aria-label="Quick filters">
        <button
          type="button"
          className="chip chip-tight chip-accent"
          aria-pressed={quick === "best_price"}
          aria-label="Best price nearby"
          title={`Lowest reported price on the shelf, nearest ${nearLabel} first`}
          onClick={() => onQuickChange(quick === "best_price" ? null : "best_price")}
        >
          <BadgeDollarSign size={14} strokeWidth={2.1} />
          <span>
            Best price<span className="max-[479px]:hidden"> nearby</span>
          </span>
        </button>
        <button
          type="button"
          className="chip chip-tight chip-accent"
          aria-pressed={quick === "freshest"}
          aria-label="Freshest in stock"
          title="In stock, most recently verified first"
          onClick={() => onQuickChange(quick === "freshest" ? null : "freshest")}
        >
          <Sparkles size={14} strokeWidth={2.1} />
          <span>
            Freshest<span className="max-[479px]:hidden"> in stock</span>
          </span>
        </button>
        <button
          type="button"
          className="chip chip-tight"
          aria-pressed={inStockOnly}
          title="Hide stores that are out of stock or don't carry it"
          onClick={() => onInStockOnlyChange(!inStockOnly)}
        >
          <PackageCheck size={14} strokeWidth={2.1} />
          In stock
        </button>
      </div>

      <div
        className="no-scrollbar fade-x-end -mx-4 flex gap-1.5 overflow-x-auto px-4"
        role="group"
        aria-label="Filter by neighborhood"
      >
        <button
          type="button"
          className="chip"
          aria-pressed={hood === null}
          onClick={() => onHoodChange(null)}
        >
          All SF
        </button>
        {selectedMissing && (
          <button type="button" className="chip" aria-pressed onClick={() => onHoodChange(null)}>
            {hood.short}
            <X size={13} strokeWidth={2.4} />
          </button>
        )}
        {pills.map(({ hood: h, count }) => {
          const selected = hood?.id === h.id;
          return (
            <button
              key={h.id}
              type="button"
              className={cx("chip", count === 0 && !selected && "!text-ink-3")}
              aria-pressed={selected}
              onClick={() => onHoodChange(selected ? null : h)}
            >
              {h.short}
              <span className="count">{count}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
