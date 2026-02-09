"use client";

import {
  AdvancedMarker,
  InfoWindow,
  useAdvancedMarkerRef,
} from "@vis.gl/react-google-maps";
import type { Pin } from "@/lib/types";
import { getDirectionsUrl } from "@/lib/types";
import AvailabilityBadge from "./AvailabilityBadge";
import { timeAgo, isNew } from "@/lib/utils";

export default function PinMarker({
  pin,
  isSelected,
  onSelect,
  onEdit,
  onDelete,
}: {
  pin: Pin;
  isSelected: boolean;
  onSelect: (pin: Pin | null) => void;
  onEdit: (pin: Pin) => void;
  onDelete: (pin: Pin) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const inStock = pin.availability === "in_stock";
  const outOfStock = pin.availability === "out_of_stock";

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: pin.lat, lng: pin.lng }}
        onClick={() => onSelect(isSelected ? null : pin)}
      >
        <div className="relative flex items-center justify-center cursor-pointer">
          {inStock && !isSelected && (
            <div
              className="absolute w-10 h-10 rounded-full marker-pulse"
              style={{ background: "transparent" }}
            />
          )}
          <div
            className={`relative flex items-center justify-center rounded-full
              shadow-lg border-2 border-white transition-transform duration-200
              ${isSelected ? "w-11 h-11 scale-110" : "w-9 h-9"}
              ${outOfStock ? "opacity-50 grayscale" : ""}
            `}
            style={{
              backgroundColor: outOfStock ? "#9CA3AF" : "var(--accent)",
            }}
          >
            <span
              className={`text-white font-black tracking-wider ${
                isSelected ? "text-sm" : "text-xs"
              }`}
            >
              Z
            </span>
          </div>
          {isNew(pin.created_at) && (
            <span className="absolute -top-2 -right-2 bg-amber-400 text-[8px] font-bold text-amber-900 px-1.5 py-0.5 rounded-full shadow-sm">
              NEW
            </span>
          )}
        </div>
      </AdvancedMarker>

      {isSelected && marker && (
        <InfoWindow
          anchor={marker}
          onCloseClick={() => onSelect(null)}
          maxWidth={300}
        >
          <div className="p-2 min-w-[220px]">
            {/* Name + Price */}
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-bold text-sm text-gray-900 leading-tight">
                {pin.name}
              </h3>
              {pin.price && (
                <span
                  className="shrink-0 text-base font-black px-2 py-0.5 rounded-lg"
                  style={{
                    backgroundColor: "var(--accent-light)",
                    color: "var(--accent-dark)",
                  }}
                >
                  {pin.price}
                </span>
              )}
            </div>

            {pin.address && (
              <p className="text-xs text-gray-500 mt-1">{pin.address}</p>
            )}

            {/* Flavors */}
            {pin.flavors && (
              <div className="mt-2.5 flex flex-wrap gap-1">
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

            {/* Status + time */}
            <div className="flex items-center gap-2 mt-2">
              <AvailabilityBadge availability={pin.availability} size="xs" />
              <span className="text-[10px] text-gray-400">
                {timeAgo(pin.created_at)}
              </span>
            </div>

            {pin.notes && (
              <p className="text-xs text-gray-500 mt-2 italic">{pin.notes}</p>
            )}

            {/* Action buttons */}
            <div className="mt-3 flex gap-2">
              <a
                href={getDirectionsUrl(pin.lat, pin.lng)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold text-white"
                style={{ backgroundColor: "var(--accent)" }}
                onClick={(e) => e.stopPropagation()}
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
                onClick={(e) => {
                  e.stopPropagation();
                  onEdit(pin);
                }}
                className="w-9 h-9 flex items-center justify-center rounded-lg bg-gray-100 hover:bg-gray-200 transition-colors"
                aria-label="Edit pin"
              >
                <svg
                  className="w-4 h-4 text-gray-600"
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
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(pin);
                }}
                className="w-9 h-9 flex items-center justify-center rounded-lg bg-red-50 hover:bg-red-100 transition-colors"
                aria-label="Delete pin"
              >
                <svg
                  className="w-4 h-4 text-red-500"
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
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}
