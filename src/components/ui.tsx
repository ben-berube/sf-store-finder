import { UNVERIFIED_LABEL } from "@/lib/candidates";
import { flavorMark, flavorMarkInk, type FlavorTheme } from "@/lib/flavors";
import { SAMPLE_DATA_LABEL } from "@/lib/sample-pins";
import { STOCK_META, type StockKey } from "@/lib/status";
import { cx } from "@/lib/utils";

/** A flavor rendered as a pouch tin: brushed-metal rim, colored lid, two-letter stamp. */
export function FlavorPuck({
  flavor,
  size = 44,
  active = false,
  dim = false,
  ping = false,
  mark,
}: {
  flavor: FlavorTheme;
  size?: number;
  active?: boolean;
  dim?: boolean;
  ping?: boolean;
  mark?: string;
}) {
  return (
    <span
      className="puck"
      data-active={active}
      data-dim={dim}
      style={{
        ["--puck" as string]: flavor.color,
        ["--puck-glow" as string]: flavor.glow,
        ["--puck-ink" as string]: flavorMarkInk(flavor),
        ["--size" as string]: `${size}px`,
      }}
    >
      {ping && (
        <>
          <span className="puck-ping" />
          <span className="puck-ping" />
        </>
      )}
      <span className="puck-mark">{mark ?? flavorMark(flavor)}</span>
    </span>
  );
}

export function StockBadge({ stock, size = "md" }: { stock: StockKey; size?: "sm" | "md" }) {
  const meta = STOCK_META[stock];
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 rounded-full font-semibold whitespace-nowrap",
        size === "sm" ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-1 text-xs"
      )}
      style={{
        color: meta.ink,
        background: meta.wash,
        boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${meta.color} 45%, transparent)`,
      }}
    >
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ background: meta.color, boxShadow: `0 0 calc(8px * var(--halo)) ${meta.color}` }}
      />
      {meta.label}
    </span>
  );
}

export function UnverifiedBadge({ compact = false }: { compact?: boolean }) {
  return (
    <span
      className={cx(
        "badge-unverified inline-flex items-center gap-1.5 rounded-full font-semibold whitespace-nowrap",
        compact ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-1 text-[11px]"
      )}
    >
      <span className="h-2 w-2 rounded-full border border-dashed border-current" />
      {compact ? "Unverified" : UNVERIFIED_LABEL}
    </span>
  );
}

export function SampleBadge({ compact = false }: { compact?: boolean }) {
  return (
    <span
      className={cx(
        "badge-sample inline-flex items-center rounded-full font-semibold whitespace-nowrap",
        compact ? "px-1.5 py-0.5 text-[9px] tracking-wider" : "px-2.5 py-1 text-[11px]"
      )}
      title={SAMPLE_DATA_LABEL}
    >
      {compact ? "SAMPLE" : SAMPLE_DATA_LABEL}
    </span>
  );
}

export function IconButton({
  label,
  active = false,
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={props["aria-pressed"] ?? undefined}
      className={cx(
        "grid h-10 w-10 flex-none place-items-center rounded-full transition-colors",
        active ? "bg-press text-accent-ink" : "text-ink-dim hover:bg-hover hover:text-ink",
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="kbd">{children}</kbd>;
}
