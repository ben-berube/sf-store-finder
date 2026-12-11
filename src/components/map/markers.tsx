import type { PinView } from "@/lib/pin-view";
import { STOCK_META } from "@/lib/status";

/** Verified sighting: a lit beacon. Ring color = stock, number color = price tier. */
export function Beacon({
  view,
  selected,
  onClick,
}: {
  view: PinView;
  selected: boolean;
  onClick?: () => void;
}) {
  const { pin, tier, stock, fresh, matchesFlavor } = view;
  const priceText = stock === "not_carried" ? "✕" : (tier?.short ?? "•");
  const title = [
    pin.name,
    STOCK_META[stock].label,
    stock !== "not_carried" && pin.price ? pin.price : null,
    pin.sample ? "sample data" : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <button
      type="button"
      className="beacon"
      data-stock={stock}
      data-match={matchesFlavor}
      data-selected={selected}
      style={tier && stock !== "not_carried" ? { ["--price" as string]: tier.color } : undefined}
      aria-label={title}
      title={title}
      onClick={onClick}
    >
      {fresh && (
        <>
          <span className="beacon-pulse" />
          <span className="beacon-pulse" />
        </>
      )}
      {priceText}
      {pin.sample && <span className="beacon-tag">S</span>}
    </button>
  );
}

/** Unverified lead: hollow dashed blip, no stock or price information of any kind. */
export function Blip({
  name,
  selected,
  onClick,
}: {
  name: string;
  selected: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      className="blip"
      data-selected={selected}
      aria-label={`${name} · unverified lead`}
      title={`${name} · unverified`}
      onClick={onClick}
    />
  );
}
