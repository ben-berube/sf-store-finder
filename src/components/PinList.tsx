"use client";

import { useState } from "react";
import type { Pin } from "@/lib/types";
import { getDirectionsUrl } from "@/lib/types";
import AvailabilityBadge from "./AvailabilityBadge";
import {
  timeAgo,
  isNew,
  haversineDistance,
  formatDistance,
  parsePrice,
} from "@/lib/utils";

export type SortMode = "newest" | "nearest" | "cheapest";

export default function PinList({
  pins,
  userLocation,
  sort,
  onSortChange,
  onSelectPin,
  onEditPin,
  onDeletePin,
}: {
  pins: Pin[];
  userLocation?: { lat: number; lng: number };
  sort: SortMode;
  onSortChange: (s: SortMode) => void;
  onSelectPin: (pin: Pin) => void;
  onEditPin: (pin: Pin) => void;
  onDeletePin: (pin: Pin) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState<string | null>(null);

  const sortOptions: { id: SortMode; label: string; icon: string }[] = [
    { id: "newest", label: "New", icon: "🕐" },
    { id: "nearest", label: "Near", icon: "📍" },
    { id: "cheapest", label: "Cheap", icon: "💰" },
  ];

  const prices = pins
    .map((p) => parsePrice(p.price))
    .filter((p): p is number => p !== null);
  const avgPrice =
    prices.length > 0
      ? (prices.reduce((a, b) => a + b, 0) / prices.length).toFixed(2)
      : null;
  const inStockCount = pins.filter(
    (p) => p.availability === "in_stock"
  ).length;

  return (
    <div
      className={`fixed inset-x-0 bottom-0 z-30 transition-transform duration-300 ease-out ${
        expanded ? "translate-y-0" : "translate-y-[calc(100%-4.5rem)]"
      }`}
    >
      <div className="glass-strong rounded-t-3xl shadow-2xl max-h-[65vh] flex flex-col safe-bottom">
        {/* Header */}
        <button
          onClick={() => setExpanded(!expanded)}
          className="w-full flex flex-col items-center pt-2 pb-2 px-5 cursor-pointer shrink-0"
        >
          <div className="w-10 h-1 rounded-full bg-gray-300 mb-2.5" />
          <div className="flex items-center justify-between w-full">
            <div className="flex items-center gap-3">
              <div
                className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-black"
                style={{ backgroundColor: "var(--accent)" }}
              >
                {pins.length}
              </div>
              <div className="text-left">
                <span className="text-sm font-bold text-gray-900">
                  Zyn Spot{pins.length !== 1 ? "s" : ""}
                </span>
                <div className="flex items-center gap-2 mt-0.5">
                  {avgPrice && (
                    <span className="text-[10px] text-gray-500">
                      avg ${avgPrice}
                    </span>
                  )}
                  {inStockCount > 0 && (
                    <span className="text-[10px] text-emerald-600 font-medium">
                      {inStockCount} in stock
                    </span>
                  )}
                </div>
              </div>
            </div>
            <svg
              className={`w-5 h-5 text-gray-400 transition-transform duration-300 ${
                expanded ? "rotate-180" : ""
              }`}
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={2}
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M4.5 15.75l7.5-7.5 7.5 7.5"
              />
            </svg>
          </div>
        </button>

        {/* Sort tabs */}
        <div className="flex gap-1.5 px-5 pb-3 shrink-0">
          {sortOptions.map((opt) => (
            <button
              key={opt.id}
              onClick={() => onSortChange(opt.id)}
              className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition-all ${
                sort === opt.id
                  ? "text-white shadow-sm"
                  : "bg-gray-100 text-gray-500 hover:bg-gray-200"
              }`}
              style={
                sort === opt.id
                  ? { backgroundColor: "var(--accent)" }
                  : undefined
              }
            >
              <span className="text-[11px]">{opt.icon}</span>
              {opt.label}
            </button>
          ))}
        </div>

        {/* Scrollable list */}
        <div className="overflow-y-auto px-4 pb-6 flex-1">
          {pins.length === 0 ? (
            <div className="flex flex-col items-center py-10 text-center">
              <div
                className="w-14 h-14 rounded-full flex items-center justify-center mb-3"
                style={{ backgroundColor: "var(--accent-light)" }}
              >
                <span className="text-2xl">⚡</span>
              </div>
              <p className="text-sm font-semibold text-gray-900">
                No spots yet
              </p>
              <p className="text-xs text-gray-500 mt-1 max-w-[200px]">
                Tap the + button to add the first Zyn location.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {pins.map((pin) => {
                const dist =
                  userLocation &&
                  haversineDistance(
                    userLocation.lat,
                    userLocation.lng,
                    pin.lat,
                    pin.lng
                  );
                const isConfirming = confirmingDelete === pin.id;

                return (
                  <div
                    key={pin.id}
                    className="card rounded-2xl bg-white border border-gray-100 p-3.5
                      hover:border-gray-200 transition-all shadow-sm"
                  >
                    {/* Tappable area */}
                    <button
                      onClick={() => {
                        onSelectPin(pin);
                        setExpanded(false);
                      }}
                      className="w-full text-left"
                    >
                      {/* Row 1: Name + Price */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <h3 className="text-sm font-bold text-gray-900 truncate">
                              {pin.name}
                            </h3>
                            {isNew(pin.created_at) && (
                              <span className="shrink-0 text-[9px] font-bold bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded-full">
                                NEW
                              </span>
                            )}
                          </div>
                          {pin.address && (
                            <p className="text-xs text-gray-500 truncate mt-0.5">
                              {pin.address}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          {pin.price && (
                            <span
                              className="text-sm font-black px-2 py-0.5 rounded-lg"
                              style={{
                                backgroundColor: "var(--accent-light)",
                                color: "var(--accent-dark)",
                              }}
                            >
                              {pin.price}
                            </span>
                          )}
                          {dist !== undefined && (
                            <span className="text-[10px] text-gray-400 font-medium">
                              {formatDistance(dist)}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Row 2: Flavors */}
                      {pin.flavors && (
                        <div className="flex flex-wrap gap-1 mt-2">
                          {pin.flavors.split(",").map((f) => (
                            <span
                              key={f.trim()}
                              className="inline-block rounded-full px-2 py-0.5 text-[10px] font-bold"
                              style={{
                                backgroundColor: "var(--accent-light)",
                                color: "var(--accent-dark)",
                              }}
                            >
                              {f.trim()}
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Row 3: Status + time */}
                      <div className="flex items-center gap-2 mt-2">
                        <AvailabilityBadge
                          availability={pin.availability}
                          size="xs"
                        />
                        <span className="text-[10px] text-gray-300 ml-auto shrink-0">
                          {timeAgo(pin.created_at)}
                        </span>
                      </div>
                    </button>

                    {/* Action row: Directions + Edit + Delete */}
                    <div className="mt-2.5 flex gap-2">
                      <a
                        href={getDirectionsUrl(pin.lat, pin.lng)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition-all"
                        style={{
                          color: "var(--accent)",
                          backgroundColor: "var(--accent-light)",
                        }}
                      >
                        <svg
                          className="w-3.5 h-3.5"
                          fill="none"
                          viewBox="0 0 24 24"
                          strokeWidth={2.5}
                          stroke="currentColor"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7.5"
                          />
                        </svg>
                        Directions
                      </a>
                      <button
                        onClick={() => onEditPin(pin)}
                        className="w-9 h-9 flex items-center justify-center rounded-xl bg-gray-100 hover:bg-gray-200 transition-colors"
                        aria-label="Edit"
                      >
                        <svg
                          className="w-4 h-4 text-gray-500"
                          fill="none"
                          viewBox="0 0 24 24"
                          strokeWidth={2}
                          stroke="currentColor"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0115.75 21H5.25A2.25 2.25 0 013 18.75V8.25A2.25 2.25 0 015.25 6H10"
                          />
                        </svg>
                      </button>

                      {/* Delete with confirmation */}
                      {isConfirming ? (
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => {
                              onDeletePin(pin);
                              setConfirmingDelete(null);
                            }}
                            className="px-3 h-9 flex items-center justify-center rounded-xl bg-red-500 text-white text-xs font-bold hover:bg-red-600 transition-colors"
                          >
                            Delete
                          </button>
                          <button
                            onClick={() => setConfirmingDelete(null)}
                            className="w-9 h-9 flex items-center justify-center rounded-xl bg-gray-100 hover:bg-gray-200 transition-colors"
                          >
                            <svg
                              className="w-4 h-4 text-gray-500"
                              fill="none"
                              viewBox="0 0 24 24"
                              strokeWidth={2}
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
                      ) : (
                        <button
                          onClick={() => setConfirmingDelete(pin.id)}
                          className="w-9 h-9 flex items-center justify-center rounded-xl bg-red-50 hover:bg-red-100 transition-colors"
                          aria-label="Delete"
                        >
                          <svg
                            className="w-4 h-4 text-red-400"
                            fill="none"
                            viewBox="0 0 24 24"
                            strokeWidth={2}
                            stroke="currentColor"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0"
                            />
                          </svg>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
