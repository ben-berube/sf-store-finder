"use client";

import { CornerDownLeft, MapPin, Radar, Search, X } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { categoryLabel } from "@/lib/candidates";
import { FLAVORS, type FlavorTheme } from "@/lib/flavors";
import { NEIGHBORHOODS } from "@/lib/neighborhoods";
import type { LeadView, PinView } from "@/lib/pin-view";
import { bestScore, isDirectMatch, normalizeQuery } from "@/lib/search";
import { STOCK_META } from "@/lib/status";
import { cx } from "@/lib/utils";
import { FlavorPuck, Kbd, SampleBadge, UnverifiedBadge } from "./ui";

export interface PaletteAction {
  id: string;
  title: string;
  hint?: string;
  keywords?: string;
  icon: React.ReactNode;
  run: () => void;
}

interface Item {
  id: string;
  group: string;
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  trailing?: React.ReactNode;
  run: () => void;
}

const GROUP_LIMIT = 7;

interface Ranked<T> {
  entries: T[];
  /** Score of the best match, so groups can be ordered by relevance. */
  best: number;
}

function rank<T>(
  entries: T[],
  query: string,
  fields: (entry: T) => Array<string | null | undefined>,
): Ranked<T> {
  const scored = entries
    .map((entry) => ({ entry, score: bestScore(query, fields(entry)) }))
    .filter((match) => match.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, GROUP_LIMIT);
  return { entries: scored.map((match) => match.entry), best: scored[0]?.score ?? 0 };
}

function unranked<T>(entries: T[]): Ranked<T> {
  return { entries, best: 0 };
}

export default function CommandPalette({
  onClose,
  actions,
  pins,
  leads,
  hoodCounts,
  activeFlavor,
  onFlavor,
  onHood,
  onPin,
  onLead,
  fullscreen,
}: {
  onClose: () => void;
  actions: PaletteAction[];
  pins: PinView[];
  leads: LeadView[];
  /** Verified sightings per neighborhood, for ordering and labels. */
  hoodCounts: Map<string, number>;
  activeFlavor: FlavorTheme | null;
  onFlavor: (flavor: FlavorTheme | null) => void;
  onHood: (name: string) => void;
  onPin: (view: PinView) => void;
  onLead: (view: LeadView) => void;
  fullscreen: boolean;
}) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  const items = useMemo<Item[]>(() => {
    const q = normalizeQuery(query);
    const groups: Array<{ best: number; items: Item[] }> = [];

    const matchedActions = q
      ? rank(actions, q, (action) => [action.title, action.keywords])
      : unranked(actions);
    groups.push({
      best: matchedActions.best,
      items: matchedActions.entries.map((action) => ({
        id: `action:${action.id}`,
        group: "Actions",
        title: action.title,
        subtitle: action.hint,
        icon: action.icon,
        run: action.run,
      })),
    });

    const matchedFlavors = q
      ? rank(FLAVORS, q, (flavor) => [flavor.name, "flavor"])
      : unranked(FLAVORS);
    groups.push({
      best: matchedFlavors.best,
      items: matchedFlavors.entries.map((flavor) => {
        const isActive = activeFlavor?.id === flavor.id;
        return {
          id: `flavor:${flavor.id}`,
          group: "Flavors",
          title: flavor.name,
          subtitle: isActive ? "Active filter — select to clear" : "Filter the radar by flavor",
          icon: <FlavorPuck flavor={flavor} size={26} />,
          run: () => onFlavor(isActive ? null : flavor),
        };
      }),
    });

    const hoods = q
      ? rank(NEIGHBORHOODS, q, (hood) => [hood.name, "neighborhood"])
      : unranked(
          [...NEIGHBORHOODS]
            .filter((hood) => (hoodCounts.get(hood.name) ?? 0) > 0)
            .sort((a, b) => (hoodCounts.get(b.name) ?? 0) - (hoodCounts.get(a.name) ?? 0))
            .slice(0, 6),
        );
    groups.push({
      best: hoods.best,
      items: hoods.entries.map((hood) => {
        const count = hoodCounts.get(hood.name) ?? 0;
        return {
          id: `hood:${hood.name}`,
          group: "Neighborhoods",
          title: hood.name,
          subtitle:
            count > 0
              ? `${count} verified ${count === 1 ? "sighting" : "sightings"}`
              : "No verified sightings yet",
          icon: <MapPin size={16} />,
          run: () => onHood(hood.name),
        };
      }),
    });

    const matchedPins = q
      ? rank(pins, q, (view) => [
          view.pin.name,
          view.hood,
          view.pin.address,
          view.stock === "not_carried" ? null : view.pin.flavors,
        ])
      : unranked(pins.slice(0, 5));
    groups.push({
      best: matchedPins.best,
      items: matchedPins.entries.map((view) => {
        const meta = STOCK_META[view.stock];
        return {
          id: `pin:${view.pin.id}`,
          group: "Verified sightings",
          title: view.pin.name,
          subtitle: [view.hood, meta.label, view.stock === "not_carried" ? null : view.pin.price]
            .filter(Boolean)
            .join(" · "),
          icon: (
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ background: meta.color, boxShadow: `0 0 10px ${meta.color}` }}
            />
          ),
          trailing: view.pin.sample ? <SampleBadge compact /> : undefined,
          run: () => onPin(view),
        };
      }),
    });

    if (q) {
      const matchedLeads = rank(leads, q, (lead) => [lead.lead.name, lead.hood, lead.lead.address]);
      groups.push({
        best: matchedLeads.best,
        items: matchedLeads.entries.map((view) => ({
          id: `lead:${view.lead.id}`,
          group: "Unverified leads",
          title: view.lead.name,
          subtitle: [categoryLabel(view.lead.category), view.hood].filter(Boolean).join(" · "),
          icon: <Radar size={16} className="text-ink-faint" />,
          trailing: <UnverifiedBadge compact />,
          run: () => onLead(view),
        })),
      });
    }

    // A group that only matched loosely ("frisco" inside "San Francisco") must not sit above a
    // group with a direct hit; otherwise the default order stands.
    if (q) groups.sort((a, b) => Number(isDirectMatch(b.best)) - Number(isDirectMatch(a.best)));
    return groups.flatMap((group) => group.items);
  }, [query, actions, pins, leads, hoodCounts, activeFlavor, onFlavor, onHood, onPin, onLead]);

  const active = Math.min(activeIndex, Math.max(0, items.length - 1));

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const run = (item: Item | undefined) => {
    if (!item) return;
    onClose();
    item.run();
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        setActiveIndex(items.length === 0 ? 0 : (active + 1) % items.length);
        break;
      case "ArrowUp":
        event.preventDefault();
        setActiveIndex(items.length === 0 ? 0 : (active - 1 + items.length) % items.length);
        break;
      case "Enter":
        event.preventDefault();
        run(items[active]);
        break;
      case "Escape":
        event.preventDefault();
        event.stopPropagation();
        onClose();
        break;
      default:
    }
  };

  return (
    <motion.div
      className="fixed inset-0 z-[60] flex justify-center bg-black/60 backdrop-blur-sm"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.14 }}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="Search stores, flavors and neighborhoods"
        className={cx(
          "glass-solid flex flex-col overflow-hidden",
          fullscreen
            ? "safe-top h-full w-full"
            : "mt-[12vh] h-fit max-h-[70vh] w-[min(640px,calc(100vw-32px))] rounded-3xl"
        )}
        initial={{ opacity: 0, y: fullscreen ? 24 : -12, scale: fullscreen ? 1 : 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: fullscreen ? 24 : -8, scale: fullscreen ? 1 : 0.98 }}
        transition={{ duration: 0.18, ease: [0.2, 0.8, 0.2, 1] }}
        onKeyDown={onKeyDown}
      >
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search size={18} className="flex-none text-accent" />
          <input
            autoFocus
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            placeholder="Search stores, flavors, neighborhoods…"
            className="h-14 min-w-0 flex-1 bg-transparent text-base text-ink placeholder:text-ink-faint focus:outline-none"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-results"
            aria-activedescendant={items[active] ? `palette-${active}` : undefined}
            autoComplete="off"
            spellCheck={false}
          />
          {fullscreen ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close search"
              className="grid h-9 w-9 place-items-center rounded-full text-ink-dim"
            >
              <X size={18} />
            </button>
          ) : (
            <Kbd>esc</Kbd>
          )}
        </div>

        <div
          ref={listRef}
          id="palette-results"
          role="listbox"
          className="thin-scrollbar min-h-0 flex-1 overflow-y-auto p-2"
        >
          {items.length === 0 ? (
            <p className="px-3 py-10 text-center text-sm text-ink-faint">
              Nothing matches “{query}”. Try a store name, a flavor like Citrus, or a neighborhood.
            </p>
          ) : (
            items.map((item, index) => {
              const showGroup = index === 0 || items[index - 1].group !== item.group;
              const isActive = index === active;
              return (
                <div key={item.id}>
                  {showGroup && <p className="eyebrow px-3 pb-1 pt-3">{item.group}</p>}
                  <div
                    id={`palette-${index}`}
                    data-index={index}
                    role="option"
                    aria-selected={isActive}
                    onPointerMove={() => {
                      if (!isActive) setActiveIndex(index);
                    }}
                    onClick={() => run(item)}
                    className={cx(
                      "flex items-center gap-3 rounded-xl px-3 py-2.5",
                      isActive ? "bg-white/9" : ""
                    )}
                  >
                    <span className="grid h-7 w-7 flex-none place-items-center text-ink-dim">
                      {item.icon}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-ink">{item.title}</span>
                      {item.subtitle && (
                        <span className="block truncate text-xs text-ink-faint">{item.subtitle}</span>
                      )}
                    </span>
                    {item.trailing}
                    {isActive && !fullscreen && (
                      <CornerDownLeft size={14} className="flex-none text-ink-faint" />
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {!fullscreen && (
          <div className="flex items-center gap-4 border-t border-line px-4 py-2.5 text-[11px] text-ink-faint">
            <span className="flex items-center gap-1.5">
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd> navigate
            </span>
            <span className="flex items-center gap-1.5">
              <Kbd>↵</Kbd> select
            </span>
            <span className="ml-auto">Leads are unverified until a scout checks them</span>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}
