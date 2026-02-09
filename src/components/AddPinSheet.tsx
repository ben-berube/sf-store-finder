"use client";

import { useState, useEffect, useCallback } from "react";
import type { Availability, NewPin, Pin } from "@/lib/types";
import { PRICE_RANGES } from "@/lib/types";
import { FLAVORS } from "@/lib/flavors";
import AddressAutocomplete, { type PlaceResult } from "./AddressAutocomplete";

export default function AddPinSheet({
  isOpen,
  onClose,
  onSubmit,
  editPin,
  prefillLat,
  prefillLng,
}: {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (pin: NewPin) => Promise<void>;
  editPin?: Pin | null;
  prefillLat?: number;
  prefillLng?: number;
}) {
  const isEditing = !!editPin;

  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    null
  );
  const [price, setPrice] = useState("");
  const [availability, setAvailability] = useState<Availability | "">("");
  const [selectedFlavors, setSelectedFlavors] = useState<Set<string>>(
    new Set()
  );
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [autocompleteKey, setAutocompleteKey] = useState(0);

  // Populate form when sheet opens
  useEffect(() => {
    if (!isOpen) {
      setName("");
      setAddress("");
      setCoords(null);
      setPrice("");
      setAvailability("");
      setSelectedFlavors(new Set());
      setNotes("");
      return;
    }

    if (editPin) {
      // Edit mode — populate from existing pin
      setName(editPin.name);
      setAddress(editPin.address || "");
      setCoords({ lat: editPin.lat, lng: editPin.lng });
      setPrice(editPin.price || "");
      setAvailability((editPin.availability as Availability) || "");
      setSelectedFlavors(
        new Set(
          editPin.flavors
            ? editPin.flavors.split(",").map((f) => f.trim())
            : []
        )
      );
      setNotes(editPin.notes || "");
    } else if (prefillLat !== undefined && prefillLng !== undefined) {
      setCoords({ lat: prefillLat, lng: prefillLng });
    }

    setAutocompleteKey((k) => k + 1);
  }, [isOpen, editPin, prefillLat, prefillLng]);

  const handlePlaceSelect = useCallback((place: PlaceResult) => {
    setCoords({ lat: place.lat, lng: place.lng });
    setAddress(place.address);
    setName((prev) => prev || place.name);
  }, []);

  const toggleFlavor = (flavorName: string) => {
    setSelectedFlavors((prev) => {
      const next = new Set(prev);
      if (next.has(flavorName)) next.delete(flavorName);
      else next.add(flavorName);
      return next;
    });
  };

  const canSubmit = name.trim() && coords && !submitting;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || !coords) return;

    setSubmitting(true);
    try {
      await onSubmit({
        name: name.trim(),
        address: address || undefined,
        lat: coords.lat,
        lng: coords.lng,
        price: price || undefined,
        availability: (availability as Availability) || undefined,
        flavors:
          selectedFlavors.size > 0
            ? Array.from(selectedFlavors).join(", ")
            : undefined,
        notes: notes || undefined,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      {/* Backdrop */}
      <div
        className={`fixed inset-0 bg-black/50 z-40 transition-opacity duration-300 ${
          isOpen ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
        onClick={onClose}
      />

      {/* Sheet */}
      <div
        className={`fixed inset-x-0 bottom-0 z-50 transform transition-transform duration-300 ease-out ${
          isOpen ? "translate-y-0" : "translate-y-full"
        }`}
      >
        <div className="bg-white rounded-t-3xl shadow-2xl max-h-[90vh] overflow-y-auto safe-bottom">
          {/* Drag handle */}
          <div className="flex justify-center pt-3 pb-1 sticky top-0 bg-white rounded-t-3xl z-10">
            <div className="w-10 h-1 rounded-full bg-gray-300" />
          </div>

          <div className="px-5 pb-8">
            {/* Header */}
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 className="text-xl font-black text-gray-900 tracking-tight">
                  {isEditing ? "Edit Pin" : "Drop a Pin"}
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  {isEditing
                    ? "Update this location's info"
                    : "Search for the store to place it on the map"}
                </p>
              </div>
              <button
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center hover:bg-gray-200"
                aria-label="Close"
              >
                <svg
                  className="w-4 h-4 text-gray-500"
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth={2.5}
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
              {/* ── Address (Autocomplete) ── */}
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-1.5">
                  Store Location *
                </label>
                {isEditing && address ? (
                  /* In edit mode, show current address with option to change */
                  <div>
                    <p className="text-sm text-gray-700 bg-gray-50 rounded-xl px-4 py-3 border border-gray-200 mb-1.5">
                      {address}
                    </p>
                    <AddressAutocomplete
                      key={autocompleteKey}
                      onPlaceSelect={handlePlaceSelect}
                      placeholder="Search to change location..."
                      className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm text-gray-900 placeholder-gray-400 bg-gray-50"
                    />
                  </div>
                ) : (
                  <AddressAutocomplete
                    key={autocompleteKey}
                    onPlaceSelect={handlePlaceSelect}
                    placeholder="Search store name or address..."
                    className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm text-gray-900 placeholder-gray-400 bg-gray-50"
                  />
                )}
                {coords && (
                  <p className="text-[10px] text-emerald-600 font-medium mt-1 flex items-center gap-1">
                    <span>&#10003;</span> Pin at {coords.lat.toFixed(4)},{" "}
                    {coords.lng.toFixed(4)}
                  </p>
                )}
                {!coords && (
                  <p className="text-[10px] text-gray-400 mt-1">
                    Select from suggestions to place the pin accurately
                  </p>
                )}
              </div>

              {/* ── Store Name ── */}
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-1.5">
                  Store Name *
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Auto-filled from search, or type manually"
                  required
                  className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm text-gray-900 placeholder-gray-400 bg-gray-50"
                />
              </div>

              {/* ── Price Range (PROMINENT) ── */}
              <div>
                <label
                  className="block text-xs font-semibold uppercase tracking-wider mb-2"
                  style={{ color: "var(--accent-dark)" }}
                >
                  Price Range
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {PRICE_RANGES.map((range) => (
                    <button
                      key={range}
                      type="button"
                      onClick={() => setPrice(price === range ? "" : range)}
                      className={`rounded-xl py-2.5 text-sm font-bold transition-all border ${
                        price === range
                          ? "text-white border-transparent shadow-sm"
                          : "text-gray-700 border-gray-200 bg-gray-50 hover:border-gray-300"
                      }`}
                      style={
                        price === range
                          ? { backgroundColor: "var(--accent)" }
                          : undefined
                      }
                    >
                      {range}
                    </button>
                  ))}
                </div>
              </div>

              {/* ── Flavors (PROMINENT) ── */}
              <div>
                <label
                  className="block text-xs font-semibold uppercase tracking-wider mb-2"
                  style={{ color: "var(--accent-dark)" }}
                >
                  Flavors Available
                </label>
                <div className="flex flex-wrap gap-2">
                  {FLAVORS.map((f) => {
                    const active = selectedFlavors.has(f.name);
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => toggleFlavor(f.name)}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-bold transition-all border ${
                          active
                            ? "text-white border-transparent shadow-sm"
                            : "text-gray-600 border-gray-200 bg-gray-50 hover:border-gray-300"
                        }`}
                        style={
                          active
                            ? { backgroundColor: f.color, borderColor: f.color }
                            : undefined
                        }
                      >
                        <span
                          className={`w-3 h-3 rounded-full shrink-0 ${
                            active ? "bg-white/30" : ""
                          }`}
                          style={
                            !active ? { backgroundColor: f.color } : undefined
                          }
                        />
                        {f.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* ── Availability ── */}
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-1.5">
                  Stock Status
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { value: "in_stock", label: "In Stock", color: "#10B981" },
                      { value: "limited", label: "Limited", color: "#F59E0B" },
                      {
                        value: "out_of_stock",
                        label: "Out",
                        color: "#EF4444",
                      },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        setAvailability(
                          availability === opt.value ? "" : opt.value
                        )
                      }
                      className={`rounded-xl py-2.5 text-xs font-bold transition-all border flex items-center justify-center gap-1.5 ${
                        availability === opt.value
                          ? "text-white border-transparent shadow-sm"
                          : "text-gray-600 border-gray-200 bg-gray-50"
                      }`}
                      style={
                        availability === opt.value
                          ? { backgroundColor: opt.color }
                          : undefined
                      }
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          availability === opt.value ? "bg-white/40" : ""
                        }`}
                        style={
                          availability !== opt.value
                            ? { backgroundColor: opt.color }
                            : undefined
                        }
                      />
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* ── Notes ── */}
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-1.5">
                  Notes
                </label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Hours, behind counter, strengths (3mg/6mg)..."
                  rows={2}
                  className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm text-gray-900 placeholder-gray-400 bg-gray-50 resize-none"
                />
              </div>

              {/* ── Submit ── */}
              <button
                type="submit"
                disabled={!canSubmit}
                className="w-full rounded-xl px-4 py-3.5 text-sm font-bold text-white shadow-lg
                  disabled:opacity-40 disabled:cursor-not-allowed
                  active:scale-[0.98] transition-all"
                style={{ backgroundColor: "var(--accent)" }}
              >
                {submitting ? (
                  <span className="flex items-center justify-center gap-2">
                    <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                    {isEditing ? "Updating..." : "Adding..."}
                  </span>
                ) : !coords ? (
                  "Search for a location first"
                ) : isEditing ? (
                  "Update Pin"
                ) : (
                  "⚡ Drop Pin"
                )}
              </button>
            </form>
          </div>
        </div>
      </div>
    </>
  );
}
