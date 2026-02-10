"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { APIProvider } from "@vis.gl/react-google-maps";
import dynamic from "next/dynamic";
import type { Pin, NewPin } from "@/lib/types";
import {
  DEFAULT_FLAVOR,
  applyFlavorTheme,
  type FlavorTheme,
} from "@/lib/flavors";
import { haversineDistance, parsePrice } from "@/lib/utils";
import FlavorPicker from "@/components/FlavorPicker";
import AddPinSheet from "@/components/AddPinSheet";
import PinList, { type SortMode } from "@/components/PinList";

const MapView = dynamic(() => import("@/components/MapView"), {
  ssr: false,
  loading: () => (
    <div className="h-full w-full flex items-center justify-center bg-gray-50">
      <div className="flex flex-col items-center gap-3">
        <div
          className="w-12 h-12 rounded-full flex items-center justify-center animate-pulse"
          style={{ backgroundColor: "var(--accent-light)" }}
        >
          <span
            className="text-lg font-black"
            style={{ color: "var(--accent)" }}
          >
            Z
          </span>
        </div>
        <span className="text-sm text-gray-400 font-medium">
          Loading map...
        </span>
      </div>
    </div>
  ),
});

export default function Home() {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "";

  return (
    <APIProvider apiKey={apiKey}>
      <AppContent />
    </APIProvider>
  );
}

function AppContent() {
  // ─── State ────────────────────────────────────
  const [pins, setPins] = useState<Pin[]>([]);
  const [selectedPin, setSelectedPin] = useState<Pin | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [newPinCoords, setNewPinCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [userLocation, setUserLocation] = useState<
    { lat: number; lng: number } | undefined
  >();
  const [flavor, setFlavor] = useState<FlavorTheme>(DEFAULT_FLAVOR);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortMode>("newest");
  const [flyTo, setFlyTo] = useState<{ lat: number; lng: number } | null>(
    null
  );
  const [editingPin, setEditingPin] = useState<Pin | null>(null);

  // ─── Theme ────────────────────────────────────
  useEffect(() => {
    applyFlavorTheme(flavor);
  }, [flavor]);

  // ─── Fetch pins ───────────────────────────────
  useEffect(() => {
    fetchPins();
  }, []);

  // ─── GPS ──────────────────────────────────────
  useEffect(() => {
    if ("geolocation" in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          setUserLocation({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          }),
        () => {}
      );
    }
  }, []);

  const fetchPins = async () => {
    try {
      const res = await fetch("/api/pins");
      if (res.ok) setPins(await res.json());
    } catch {
      /* offline / not configured */
    }
  };

  // ─── Handlers ─────────────────────────────────
  const handleMapClick = useCallback((lat: number, lng: number) => {
    setNewPinCoords({ lat, lng });
    setSheetOpen(true);
    setSelectedPin(null);
  }, []);

  const handleAddPin = async (newPin: NewPin) => {
    const res = await fetch("/api/pins", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newPin),
    });
    if (res.ok) {
      const pin = await res.json();
      setPins((prev) => [pin, ...prev]);
      // Fly to the new pin
      setFlyTo({ lat: pin.lat, lng: pin.lng });
      setSelectedPin(pin);
    }
  };

  const handleSelectFromList = useCallback((pin: Pin) => {
    setSelectedPin(pin);
    setFlyTo({ lat: pin.lat, lng: pin.lng });
  }, []);

  const handleFAB = () => {
    setEditingPin(null);
    setNewPinCoords(null);
    setSheetOpen(true);
  };

  const handleEditPin = useCallback((pin: Pin) => {
    setEditingPin(pin);
    setSelectedPin(null);
    setSheetOpen(true);
  }, []);

  const handleUpdatePin = async (updatedData: NewPin) => {
    if (!editingPin) return;
    const res = await fetch(`/api/pins/${editingPin.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updatedData),
    });
    if (res.ok) {
      const updated = await res.json();
      setPins((prev) =>
        prev.map((p) => (p.id === editingPin.id ? updated : p))
      );
      setSelectedPin(updated);
      setFlyTo({ lat: updated.lat, lng: updated.lng });
    }
  };

  const handleDeletePin = useCallback(async (pin: Pin) => {
    const res = await fetch(`/api/pins/${pin.id}`, { method: "DELETE" });
    if (res.ok) {
      setPins((prev) => prev.filter((p) => p.id !== pin.id));
      setSelectedPin(null);
    }
  }, []);

  // ─── Active flavor filter name (null = show all) ──
  const flavorFilter = flavor.id === "all" ? null : flavor.name;

  // ─── Filtered + sorted pins ───────────────────
  const sortedPins = useMemo(() => {
    let result = [...pins];

    // Flavor filter from picker
    if (flavorFilter) {
      const fq = flavorFilter.toLowerCase();
      result = result.filter(
        (p) => p.flavors?.toLowerCase().includes(fq)
      );
    }

    // Text search
    if (search) {
      const q = search.toLowerCase();
      result = result.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.address?.toLowerCase().includes(q) ||
          p.flavors?.toLowerCase().includes(q)
      );
    }

    switch (sort) {
      case "nearest":
        if (userLocation) {
          result.sort((a, b) => {
            const dA = haversineDistance(
              userLocation.lat,
              userLocation.lng,
              a.lat,
              a.lng
            );
            const dB = haversineDistance(
              userLocation.lat,
              userLocation.lng,
              b.lat,
              b.lng
            );
            return dA - dB;
          });
        }
        break;
      case "cheapest":
        result.sort((a, b) => {
          const pA = parsePrice(a.price) ?? Infinity;
          const pB = parsePrice(b.price) ?? Infinity;
          return pA - pB;
        });
        break;
      case "newest":
      default:
        break;
    }

    return result;
  }, [pins, flavorFilter, search, sort, userLocation]);

  // ─── Render ───────────────────────────────────
  return (
    <div className="h-[100dvh] w-full relative overflow-hidden">
      {/* Color wash overlay when flavor is active */}
      <div
        className="absolute inset-0 z-[1] pointer-events-none transition-opacity duration-500"
        style={{
          background: flavorFilter
            ? `radial-gradient(ellipse at top, var(--accent-light) 0%, transparent 60%)`
            : "none",
          opacity: flavorFilter ? 0.6 : 0,
        }}
      />

      {/* Full-screen Map */}
      <MapView
        pins={sortedPins}
        selectedPin={selectedPin}
        onSelectPin={setSelectedPin}
        onMapClick={handleMapClick}
        onEditPin={handleEditPin}
        onDeletePin={handleDeletePin}
        center={userLocation}
        flyTo={flyTo}
      />

      {/* Floating Glass Header */}
      <div className="fixed top-0 inset-x-0 z-20 safe-top pointer-events-none">
        <div className="glass rounded-b-3xl mx-0 p-4 pb-3 shadow-lg pointer-events-auto">
          {/* Logo row */}
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2.5">
              <div
                className="w-10 h-10 rounded-full flex items-center justify-center shadow-md"
                style={{ backgroundColor: "var(--accent)" }}
              >
                <span className="text-white text-base font-black">⚡</span>
              </div>
              <div>
                <h1 className="text-xl font-black tracking-tight text-gray-900 leading-none">
                  ZAP
                </h1>
                <p className="text-[10px] font-medium text-gray-500 mt-0.5 tracking-wide uppercase">
                  Find Zyns Near You
                </p>
              </div>
            </div>
            <div
              className="rounded-full px-3 py-1.5 text-[11px] font-bold text-white shadow-sm transition-all duration-300"
              style={{ backgroundColor: "var(--accent)" }}
            >
              {flavorFilter
                ? `${sortedPins.length} / ${pins.length}`
                : `${pins.length} spot${pins.length !== 1 ? "s" : ""}`}
            </div>
          </div>

          {/* Flavor picker */}
          <FlavorPicker current={flavor} onSelect={setFlavor} />

          {/* Search bar */}
          <div className="mt-3 relative">
            <svg
              className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={2}
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z"
              />
            </svg>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search stores, flavors..."
              className="w-full rounded-xl border border-gray-200 bg-white/70 pl-9 pr-4 py-2.5 text-sm text-gray-900 placeholder-gray-400"
            />
            {search && (
              <button
                onClick={() => setSearch("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-gray-200 flex items-center justify-center"
              >
                <svg
                  className="w-3 h-3 text-gray-500"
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
            )}
          </div>
        </div>
      </div>

      {/* FAB */}
      {!sheetOpen && (
        <button
          onClick={handleFAB}
          className="fab fab-float fixed right-4 bottom-24 z-40 flex h-14 w-14 items-center justify-center
            rounded-full text-white shadow-xl active:scale-90 transition-transform"
          style={{ backgroundColor: "var(--accent)" }}
          aria-label="Add Zyn location"
        >
          <svg
            className="w-7 h-7"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={2.5}
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 4.5v15m7.5-7.5h-15"
            />
          </svg>
        </button>
      )}

      {/* Pin List Drawer */}
      {!sheetOpen && (
        <PinList
          pins={sortedPins}
          userLocation={userLocation}
          sort={sort}
          onSortChange={setSort}
          onSelectPin={handleSelectFromList}
          onEditPin={handleEditPin}
          onDeletePin={handleDeletePin}
        />
      )}

      {/* Add Pin Bottom Sheet */}
      <AddPinSheet
        isOpen={sheetOpen}
        onClose={() => {
          setSheetOpen(false);
          setNewPinCoords(null);
          setEditingPin(null);
        }}
        onSubmit={editingPin ? handleUpdatePin : handleAddPin}
        editPin={editingPin}
        prefillLat={newPinCoords?.lat}
        prefillLng={newPinCoords?.lng}
      />
    </div>
  );
}
