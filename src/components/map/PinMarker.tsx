import { Crown } from "lucide-react";
import { memo } from "react";
import { formatPrice } from "@/lib/pricing";
import { pinStatus, STATUS_META, type Pin, type PinStatus } from "@/lib/types";
import { freshnessOf, lastVerifiedAt } from "@/lib/utils";

const TAG_FALLBACK: Record<PinStatus, string> = {
  in_stock: "In stock",
  limited: "Limited",
  out_of_stock: "Out",
  not_carried: "No Zyn",
  unknown: "Seen",
};

interface PinMarkerProps {
  pin: Pin;
  selected: boolean;
  best: boolean;
  /** Carries the flavor currently being filtered for. */
  match: boolean;
  now: number;
  onSelect(id: string): void;
}

/** A verified sighting on the map: status dot plus the reported price band. */
export const PinMarker = memo(function PinMarker({
  pin,
  selected,
  best,
  match,
  now,
  onSelect,
}: PinMarkerProps) {
  const status = pinStatus(pin);
  const price = status === "not_carried" ? null : formatPrice(pin.price);
  const label = price ?? TAG_FALLBACK[status];

  return (
    <button
      type="button"
      className="marker"
      data-status={status}
      data-selected={selected}
      data-best={best}
      data-match={match}
      data-pending={pin.pending === true}
      data-fresh={freshnessOf(lastVerifiedAt(pin), now)}
      aria-label={`${pin.name}: ${STATUS_META[status].label}${price ? `, ${price}` : ""}${
        pin.sample ? " (sample data)" : ""
      }`}
      aria-pressed={selected}
      onClick={(event) => {
        event.stopPropagation();
        onSelect(pin.id);
      }}
    >
      <span className="marker-tag">
        {best ? (
          <span className="marker-crown">
            <Crown size={10} strokeWidth={2.6} />
          </span>
        ) : (
          <span className="marker-dot" />
        )}
        <span>{label}</span>
        {pin.sample && <span className="marker-sample">SAMPLE</span>}
      </span>
    </button>
  );
});
