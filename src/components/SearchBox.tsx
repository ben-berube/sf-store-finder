"use client";

import { MapPin, Search, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { CATEGORY_META, type Candidate } from "@/lib/candidates";
import { matchesQuery } from "@/lib/filters";
import { FLAVORS, type FlavorTheme } from "@/lib/flavors";
import { NEIGHBORHOODS, type Neighborhood } from "@/lib/neighborhoods";
import { formatPrice } from "@/lib/pricing";
import { pinStatus, STATUS_META, type Pin } from "@/lib/types";
import { cx } from "@/lib/utils";
import { LeadGlyph, Puck, SampleBadge } from "./ui";

type Result =
  | { kind: "hood"; key: string; hood: Neighborhood }
  | { kind: "flavor"; key: string; flavor: FlavorTheme }
  | { kind: "pin"; key: string; pin: Pin }
  | { kind: "lead"; key: string; lead: Candidate };

interface SearchBoxProps {
  pins: Pin[];
  leads: Candidate[];
  onPickHood(hood: Neighborhood): void;
  onPickFlavor(flavor: FlavorTheme): void;
  onPickPin(pin: Pin): void;
  onPickLead(lead: Candidate): void;
  placeholder?: string;
  className?: string;
}

const GROUP_LABEL: Record<Result["kind"], string> = {
  hood: "Neighborhoods",
  flavor: "Flavors",
  pin: "Verified sightings",
  lead: "Unverified — needs check",
};

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}

/** Names that start with the query outrank names that merely contain it. */
function prefixFirst<T>(items: T[], query: string, label: (item: T) => string): T[] {
  const q = query.toLowerCase();
  const rank = (item: T) => (label(item).toLowerCase().startsWith(q) ? 0 : 1);
  return [...items].sort((a, b) => rank(a) - rank(b));
}

/** Search across neighborhoods, flavors, verified stores and unverified leads. */
export function SearchBox({
  pins,
  leads,
  onPickHood,
  onPickFlavor,
  onPickPin,
  onPickLead,
  placeholder = "Search stores or neighborhoods",
  className,
}: SearchBoxProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const shortcut =
        (event.key === "k" && (event.metaKey || event.ctrlKey)) ||
        (event.key === "/" && !isTyping(event.target));
      if (!shortcut) return;
      event.preventDefault();
      inputRef.current?.focus();
      inputRef.current?.select();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, []);

  const results = useMemo<Result[]>(() => {
    const q = query.trim();
    if (!q) return [];
    const hoods = prefixFirst(
      NEIGHBORHOODS.filter((h) => matchesQuery(q, h.name, h.short)),
      q,
      (h) => h.short
    ).slice(0, 4);
    const flavors = FLAVORS.filter((f) => matchesQuery(q, f.name)).slice(0, 3);
    const stores = prefixFirst(
      pins.filter((p) => matchesQuery(q, p.name, p.address, p.neighborhood)),
      q,
      (p) => p.name
    ).slice(0, 5);
    const unverified = prefixFirst(
      leads.filter((l) => matchesQuery(q, l.name, l.address, l.neighborhood)),
      q,
      (l) => l.name
    ).slice(0, 6);
    return [
      ...hoods.map((hood): Result => ({ kind: "hood", key: `h:${hood.id}`, hood })),
      ...flavors.map((flavor): Result => ({ kind: "flavor", key: `f:${flavor.id}`, flavor })),
      ...stores.map((pin): Result => ({ kind: "pin", key: `p:${pin.id}`, pin })),
      ...unverified.map((lead): Result => ({ kind: "lead", key: `l:${lead.id}`, lead })),
    ];
  }, [query, pins, leads]);

  const active = Math.min(cursor, Math.max(0, results.length - 1));

  const pick = (result: Result) => {
    switch (result.kind) {
      case "hood":
        onPickHood(result.hood);
        break;
      case "flavor":
        onPickFlavor(result.flavor);
        break;
      case "pin":
        onPickPin(result.pin);
        break;
      case "lead":
        onPickLead(result.lead);
        break;
      default: {
        const unhandled: never = result;
        return unhandled;
      }
    }
    setQuery("");
    setOpen(false);
    inputRef.current?.blur();
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setCursor(results.length ? (active + 1) % results.length : 0);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setCursor(results.length ? (active - 1 + results.length) % results.length : 0);
    } else if (event.key === "Enter") {
      if (results[active]) pick(results[active]);
    } else if (event.key === "Escape") {
      event.stopPropagation();
      if (query) setQuery("");
      else inputRef.current?.blur();
      setOpen(false);
    }
  };

  const showResults = open && query.trim().length > 0;

  return (
    <div ref={rootRef} className={cx("relative", className)}>
      <div className="relative">
        <Search
          size={17}
          strokeWidth={2.2}
          className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-3"
        />
        <input
          ref={inputRef}
          type="text"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          role="combobox"
          aria-expanded={showResults}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-label="Search stores, neighborhoods and flavors"
          placeholder={placeholder}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setCursor(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          className="field !h-12 !rounded-2xl !pr-20 !pl-10"
        />
        <div className="absolute top-1/2 right-3 flex -translate-y-1/2 items-center gap-1">
          {query ? (
            <button
              type="button"
              aria-label="Clear search"
              className="grid h-7 w-7 place-items-center rounded-full text-ink-3 hover:bg-ink/5 hover:text-ink"
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
            >
              <X size={15} strokeWidth={2.4} />
            </button>
          ) : (
            <span className="hidden items-center gap-1 lg:flex" aria-hidden>
              <kbd>⌘K</kbd>
              <kbd>/</kbd>
            </span>
          )}
        </div>
      </div>

      {showResults && (
        <div
          id={listId}
          role="listbox"
          className="card thin-scrollbar absolute inset-x-0 top-full z-30 mt-2 max-h-[min(60dvh,460px)] overflow-y-auto rounded-2xl p-1.5 shadow-float"
        >
          {results.length === 0 ? (
            <div className="px-3 py-6 text-center text-[13px] text-ink-3">
              Nothing in San Francisco matches “{query.trim()}”.
            </div>
          ) : (
            results.map((result, index) => {
              const first = index === 0 || results[index - 1].kind !== result.kind;
              return (
                <div key={result.key}>
                  {first && <div className="label px-2.5 pt-2.5 pb-1.5">{GROUP_LABEL[result.kind]}</div>}
                  <button
                    type="button"
                    role="option"
                    aria-selected={index === active}
                    onPointerEnter={() => setCursor(index)}
                    onClick={() => pick(result)}
                    className={cx(
                      "flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors",
                      index === active && "bg-ink/[0.055]"
                    )}
                  >
                    <ResultRow result={result} />
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

function ResultRow({ result }: { result: Result }) {
  switch (result.kind) {
    case "hood":
      return (
        <>
          <span className="grid h-8 w-8 flex-none place-items-center rounded-lg bg-sunk text-ink-2">
            <MapPin size={15} strokeWidth={2.2} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14px] font-medium">{result.hood.short}</span>
            {result.hood.name !== result.hood.short && (
              <span className="block truncate text-[12px] text-ink-3">{result.hood.name}</span>
            )}
          </span>
        </>
      );
    case "flavor":
      return (
        <>
          <Puck flavor={result.flavor} size="sm" className="!h-8 !w-8" />
          <span className="text-[14px] font-medium">{result.flavor.name}</span>
        </>
      );
    case "pin": {
      const status = pinStatus(result.pin);
      const price = status === "not_carried" ? null : formatPrice(result.pin.price);
      return (
        <>
          <span className="grid h-8 w-8 flex-none place-items-center">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ background: STATUS_META[status].color }}
            />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5">
              <span className="truncate text-[14px] font-medium">{result.pin.name}</span>
              {result.pin.sample && <SampleBadge className="!h-[18px] !px-1.5 !text-[9px]" />}
            </span>
            <span className="block truncate text-[12px] text-ink-3">
              {[result.pin.neighborhood, STATUS_META[status].label].filter(Boolean).join(" · ")}
            </span>
          </span>
          {price && <span className="num text-[13px] font-semibold">{price}</span>}
        </>
      );
    }
    case "lead":
      return (
        <>
          <span className="grid h-8 w-8 flex-none place-items-center">
            <LeadGlyph />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14px] font-medium text-ink-2">
              {result.lead.name}
            </span>
            <span className="block truncate text-[12px] text-ink-3">
              {[CATEGORY_META[result.lead.category].label, result.lead.neighborhood]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </span>
          <span className="text-[11.5px] font-medium text-ink-3">Check</span>
        </>
      );
    default: {
      const unhandled: never = result;
      return unhandled;
    }
  }
}
