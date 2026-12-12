"use client";

import { FLAVORS, NEUTRAL_THEME, type FlavorTheme } from "@/lib/flavors";
import { cx } from "@/lib/utils";
import { FlavorPuck } from "./ui";

export default function FlavorVault({
  active,
  onChange,
  counts,
  matched,
  total,
  compact = false,
}: {
  active: FlavorTheme | null;
  onChange: (flavor: FlavorTheme | null) => void;
  /** Verified sightings per flavor id. */
  counts: Record<string, number>;
  matched: number;
  total: number;
  compact?: boolean;
}) {
  const size = compact ? 38 : 44;

  const counter = (
    <div className="flex-none" aria-live="polite">
      <div className="eyebrow">{compact ? "Matched" : "Flavor vault"}</div>
      <div className="tnum whitespace-nowrap font-mono text-sm leading-tight">
        <span className="font-bold text-accent-ink">{matched}</span>
        <span className="text-ink-faint"> / {total}</span>
        {!compact && <span className="ml-1.5 font-sans text-[11px] text-ink-faint">sightings</span>}
      </div>
    </div>
  );

  return (
    <div
      className={cx(
        "flex items-center",
        compact ? "gap-2" : "glass gap-3 rounded-[28px] py-1 pl-5 pr-2"
      )}
    >
      {!compact && counter}
      {!compact && <div className="h-9 w-px flex-none bg-line" />}
      <div
        role="radiogroup"
        aria-label="Filter by flavor"
        className="no-scrollbar flex min-w-0 flex-1 items-start gap-0.5 overflow-x-auto px-2 py-2.5"
        style={{
          maskImage: "linear-gradient(90deg, transparent, #000 14px, #000 calc(100% - 22px), transparent)",
        }}
      >
        {compact && <div className="flex-none self-center pl-2 pr-2">{counter}</div>}
        <VaultButton
          flavor={NEUTRAL_THEME}
          label="All"
          mark="ALL"
          size={size}
          active={active === null}
          dim={false}
          count={total}
          onSelect={() => onChange(null)}
        />
        {FLAVORS.map((flavor) => {
          const isActive = active?.id === flavor.id;
          const count = counts[flavor.id] ?? 0;
          return (
            <VaultButton
              key={flavor.id}
              flavor={flavor}
              label={flavor.name}
              size={size}
              active={isActive}
              dim={count === 0 && !isActive}
              count={count}
              onSelect={() => onChange(isActive ? null : flavor)}
            />
          );
        })}
      </div>
    </div>
  );
}

function VaultButton({
  flavor,
  label,
  mark,
  size,
  active,
  dim,
  count,
  onSelect,
}: {
  flavor: FlavorTheme;
  label: string;
  mark?: string;
  size: number;
  active: boolean;
  dim: boolean;
  count: number;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      aria-label={`${label}: ${count} verified ${count === 1 ? "sighting" : "sightings"}`}
      title={`${label} · ${count} verified ${count === 1 ? "sighting" : "sightings"}`}
      onClick={onSelect}
      className="group flex w-[66px] flex-none flex-col items-center gap-2 rounded-2xl px-1 pb-0.5 pt-1 outline-offset-0"
    >
      <FlavorPuck flavor={flavor} size={size} active={active} dim={dim} ping={active} mark={mark} />
      <span
        className={cx(
          "max-w-full truncate text-[10px] font-medium leading-none transition-colors",
          active ? "text-accent-ink" : dim ? "text-ink-faint" : "text-ink-dim group-hover:text-ink"
        )}
      >
        {label}
      </span>
    </button>
  );
}
