import { CircleDashed } from "lucide-react";
import type { CSSProperties } from "react";
import { UNVERIFIED_LABEL } from "@/lib/candidates";
import { flavorByName, type FlavorTheme } from "@/lib/flavors";
import { STATUS_META, type PinStatus } from "@/lib/types";
import { cx } from "@/lib/utils";

/** A flavor tin seen from above: aluminum rim, printed lid, two-letter mark. */
export function Puck({
  flavor,
  size = "md",
  active = false,
  empty = false,
  className,
}: {
  flavor: FlavorTheme;
  size?: "sm" | "md";
  active?: boolean;
  empty?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cx("puck", className)}
      data-size={size}
      data-active={active}
      data-empty={empty}
      style={{ "--puck": flavor.color } as CSSProperties}
      aria-hidden
    >
      <span>{flavor.code}</span>
    </span>
  );
}

export function StatusBadge({ status, className }: { status: PinStatus; className?: string }) {
  const meta = STATUS_META[status];
  return (
    <span
      className={cx("badge", className)}
      style={{ background: meta.soft, color: status === "limited" ? "#8A5D00" : meta.color }}
    >
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={
          status === "not_carried"
            ? { boxShadow: `inset 0 0 0 1.5px ${meta.color}` }
            : { background: meta.color }
        }
      />
      {meta.label}
    </span>
  );
}

/** Marks sample preview rows so they can never be mistaken for live stock. */
export function SampleBadge({ className }: { className?: string }) {
  return <span className={cx("badge badge-sample", className)}>Sample</span>;
}

/** The only badge an unverified lead ever wears. */
export function UnverifiedBadge({ className }: { className?: string }) {
  return (
    <span className={cx("badge badge-unverified", className)}>
      <CircleDashed size={11} strokeWidth={2.2} />
      {UNVERIFIED_LABEL}
    </span>
  );
}

export function FlavorChip({ name }: { name: string }) {
  const flavor = flavorByName(name);
  return (
    <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-line-strong bg-raised pr-2.5 pl-1.5 text-[12.5px] font-medium text-ink">
      <span
        className="h-3.5 w-3.5 rounded-full shadow-[inset_0_0_0_1px_rgba(0,0,0,0.14),inset_0_1px_1px_rgba(255,255,255,0.4)]"
        style={{ background: flavor?.color ?? "#B9B4AA" }}
      />
      {name}
    </span>
  );
}

/** Row of small flavor dots for dense lists. */
export function FlavorDots({ names, max = 6 }: { names: string[]; max?: number }) {
  if (!names.length) return null;
  const shown = names.slice(0, max);
  return (
    <span className="inline-flex items-center" title={names.join(", ")}>
      {shown.map((name) => (
        <span
          key={name}
          className="-ml-1 h-3.5 w-3.5 rounded-full border-[1.5px] border-raised first:ml-0"
          style={{ background: flavorByName(name)?.color ?? "#B9B4AA" }}
        />
      ))}
      {names.length > max && (
        <span className="num ml-1 text-[10.5px] text-ink-3">+{names.length - max}</span>
      )}
    </span>
  );
}

/** Hollow dashed ring: the map symbol for an unverified lead. */
export function LeadGlyph({ className }: { className?: string }) {
  return (
    <span
      className={cx(
        "grid h-[18px] w-[18px] flex-none place-items-center rounded-full border-[1.5px] border-dashed border-ink/55",
        className
      )}
      aria-hidden
    >
      <span className="h-[3px] w-[3px] rounded-full bg-ink/55" />
    </span>
  );
}
