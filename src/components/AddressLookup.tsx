"use client";

import { LoaderCircle, MapPin, Search } from "lucide-react";
import { useRef, useState } from "react";
import type { GeocodeResult } from "@/lib/types";

type LookupState =
  | { status: "idle" }
  | { status: "searching" }
  | { status: "results"; results: GeocodeResult[] }
  | { status: "error"; message: string };

const MIN_QUERY = 3;

/**
 * Address field for deployments without a Google Maps key. Looks the address
 * up through `/api/geocode` (OpenStreetMap Nominatim), only when asked to:
 * Nominatim does not allow search-as-you-type.
 */
export default function AddressLookup({
  value,
  onChange,
  onPick,
}: {
  value: string;
  onChange: (value: string) => void;
  onPick: (result: GeocodeResult) => void;
}) {
  const [state, setState] = useState<LookupState>({ status: "idle" });
  const request = useRef(0);
  const query = value.trim();
  const searchable = query.length >= MIN_QUERY && state.status !== "searching";

  const search = async () => {
    if (!searchable) return;
    const id = ++request.current;
    setState({ status: "searching" });
    try {
      const response = await fetch(`/api/geocode?q=${encodeURIComponent(query)}`);
      const body = (await response.json()) as { results?: GeocodeResult[]; error?: string };
      if (id !== request.current) return;
      if (!response.ok || !body.results) {
        setState({ status: "error", message: body.error ?? "Address lookup failed." });
        return;
      }
      setState({ status: "results", results: body.results });
    } catch {
      if (id !== request.current) return;
      setState({ status: "error", message: "Address lookup is unavailable. Place the pin on the map instead." });
    }
  };

  return (
    <div>
      <div className="flex gap-2">
        <input
          className="input min-w-0 flex-1"
          value={value}
          onChange={(event) => {
            onChange(event.target.value);
            request.current += 1;
            setState({ status: "idle" });
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            void search();
          }}
          placeholder="Street address (optional)"
          aria-label="Street address"
          maxLength={240}
          autoComplete="off"
        />
        <button
          type="button"
          onClick={() => void search()}
          disabled={!searchable}
          aria-label="Find this address on the map"
          title="Find this address on the map"
          className="btn-ghost flex flex-none items-center gap-1.5 rounded-xl px-3 text-xs font-semibold"
        >
          {state.status === "searching" ? <LoaderCircle size={14} className="spin" /> : <Search size={14} />}
          Find
        </button>
      </div>

      <div aria-live="polite">
        {state.status === "error" && <p className="mt-2 text-xs text-stock-low-ink">{state.message}</p>}
        {state.status === "results" && state.results.length === 0 && (
          <p className="mt-2 text-xs text-ink-dim">
            No match inside San Francisco. Place the pin on the map instead.
          </p>
        )}
        {state.status === "results" && state.results.length > 0 && (
          <ul className="well mt-2 overflow-hidden rounded-2xl p-1">
            {state.results.map((result) => (
              <li key={`${result.lat},${result.lng},${result.label}`}>
                <button
                  type="button"
                  onClick={() => {
                    onPick(result);
                    setState({ status: "idle" });
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-hover"
                >
                  <MapPin size={14} className="flex-none text-ink-faint" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-ink">{result.label}</span>
                    {result.neighborhood && (
                      <span className="block truncate text-[11px] text-ink-faint">{result.neighborhood}</span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="mt-1.5 text-[10px] text-ink-faint">Address search © OpenStreetMap contributors (Nominatim).</p>
    </div>
  );
}
