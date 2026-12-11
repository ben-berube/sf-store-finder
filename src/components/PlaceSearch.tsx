"use client";

import { CornerDownLeft, Crosshair, LoaderCircle, MapPin, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { CATEGORY_META, type Candidate } from "@/lib/candidates";
import { matchesQuery } from "@/lib/filters";
import type { GeocodeResult } from "@/lib/types";
import { AddressAutocomplete, type PlaceResult } from "./AddressAutocomplete";
import { LeadGlyph } from "./ui";

export interface DraftPlace {
  lat: number;
  lng: number;
  address: string | null;
}

interface PlaceSearchProps {
  /** Unverified stores to match by name as the user types. */
  leads: Candidate[];
  /** Use Google Places autocomplete (requires a Maps key). */
  hasGoogle: boolean;
  onPickLead(lead: Candidate): void;
  onPickPlace(place: DraftPlace, name?: string): void;
  onPlaceOnMap(): void;
}

type Lookup =
  | { state: "idle" }
  | { state: "loading"; query: string }
  | { state: "done"; query: string; results: GeocodeResult[] }
  | { state: "error"; query: string; message: string };

/**
 * Finds where a sighting is. With a Google key this is Places autocomplete.
 * Without one it matches known stores instantly, looks an address up only on
 * request (OpenStreetMap's geocoder forbids search-as-you-type), and always
 * offers dropping the pin on the map by hand.
 */
export function PlaceSearch({
  leads,
  hasGoogle,
  onPickLead,
  onPickPlace,
  onPlaceOnMap,
}: PlaceSearchProps) {
  const [query, setQuery] = useState("");
  const [lookup, setLookup] = useState<Lookup>({ state: "idle" });

  const trimmed = query.trim();
  const matches = useMemo(
    () =>
      trimmed.length < 2
        ? []
        : leads.filter((l) => matchesQuery(trimmed, l.name, l.address)).slice(0, 5),
    [leads, trimmed]
  );

  const geocode = async () => {
    if (trimmed.length < 3) return;
    setLookup({ state: "loading", query: trimmed });
    try {
      const res = await fetch(`/api/geocode?q=${encodeURIComponent(trimmed)}`);
      const body = (await res.json()) as { results?: GeocodeResult[]; error?: string };
      if (!res.ok || !body.results) throw new Error(body.error ?? "Address lookup failed.");
      setLookup({ state: "done", query: trimmed, results: body.results });
    } catch (error) {
      setLookup({
        state: "error",
        query: trimmed,
        message: error instanceof Error ? error.message : "Address lookup failed.",
      });
    }
  };

  const placeOnMap = (
    <button type="button" className="btn btn-plain w-full" onClick={onPlaceOnMap}>
      <Crosshair size={16} />
      Place it on the map
    </button>
  );

  if (hasGoogle) {
    return (
      <div className="flex flex-col gap-2">
        <div className="relative">
          <Search
            size={16}
            className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-3"
          />
          <AddressAutocomplete
            className="field !pl-10"
            placeholder="Store name or address"
            onPlaceSelect={(place: PlaceResult) =>
              onPickPlace(
                { lat: place.lat, lng: place.lng, address: place.address || null },
                place.name
              )
            }
          />
        </div>
        {placeOnMap}
      </div>
    );
  }

  const stale = lookup.state !== "idle" && lookup.query !== trimmed;

  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <Search
          size={16}
          className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-3"
        />
        <input
          type="text"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
          className="field !pl-10"
          placeholder="Store name or street address"
          aria-label="Store name or street address"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void geocode();
            }
          }}
        />
      </div>

      {trimmed.length >= 2 && (
        <div className="card overflow-hidden rounded-[16px] p-1">
          {matches.map((lead) => (
            <button
              key={lead.id}
              type="button"
              onClick={() => onPickLead(lead)}
              className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-ink/[0.05]"
            >
              <LeadGlyph />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-medium">{lead.name}</span>
                <span className="block truncate text-[12px] text-ink-3">
                  {[CATEGORY_META[lead.category].label, lead.address ?? lead.neighborhood]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
            </button>
          ))}

          {!stale && lookup.state === "done" && lookup.results.length > 0 ? (
            lookup.results.map((result) => (
              <button
                key={`${result.lat},${result.lng}`}
                type="button"
                onClick={() =>
                  onPickPlace({ lat: result.lat, lng: result.lng, address: result.label })
                }
                className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-ink/[0.05]"
              >
                <MapPin size={17} className="flex-none text-ink-3" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-medium">{result.label}</span>
                  {result.neighborhood && (
                    <span className="block truncate text-[12px] text-ink-3">
                      {result.neighborhood}
                    </span>
                  )}
                </span>
              </button>
            ))
          ) : (
            <button
              type="button"
              disabled={trimmed.length < 3 || (!stale && lookup.state === "loading")}
              onClick={() => void geocode()}
              className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left text-[13px] text-ink-2 hover:bg-ink/[0.05] disabled:opacity-60"
            >
              {!stale && lookup.state === "loading" ? (
                <LoaderCircle size={16} className="flex-none animate-spin" />
              ) : (
                <CornerDownLeft size={16} className="flex-none text-ink-3" />
              )}
              <span className="min-w-0 flex-1 truncate">
                {!stale && lookup.state === "done"
                  ? "No San Francisco address found. Try the map instead."
                  : !stale && lookup.state === "error"
                    ? lookup.message
                    : `Look up “${trimmed}” as an address`}
              </span>
            </button>
          )}
        </div>
      )}

      {placeOnMap}
    </div>
  );
}
