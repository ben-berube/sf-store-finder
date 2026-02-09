"use client";

import { useCallback, useEffect } from "react";
import { Map, MapMouseEvent, useMap } from "@vis.gl/react-google-maps";
import type { Pin } from "@/lib/types";
import PinMarker from "./PinMarker";

const SF_CENTER = { lat: 37.7749, lng: -122.4194 };
const MAP_ID = "zyn-finder-map";

function MapController({
  flyTo,
}: {
  flyTo: { lat: number; lng: number } | null;
}) {
  const map = useMap();
  useEffect(() => {
    if (flyTo && map) {
      map.panTo(flyTo);
      if (map.getZoom()! < 15) map.setZoom(15);
    }
  }, [flyTo, map]);
  return null;
}

export default function MapView({
  pins,
  selectedPin,
  onSelectPin,
  onMapClick,
  onEditPin,
  onDeletePin,
  center,
  flyTo,
}: {
  pins: Pin[];
  selectedPin: Pin | null;
  onSelectPin: (pin: Pin | null) => void;
  onMapClick: (lat: number, lng: number) => void;
  onEditPin: (pin: Pin) => void;
  onDeletePin: (pin: Pin) => void;
  center?: { lat: number; lng: number };
  flyTo?: { lat: number; lng: number } | null;
}) {
  const handleClick = useCallback(
    (e: MapMouseEvent) => {
      if (e.detail.latLng) {
        onMapClick(e.detail.latLng.lat, e.detail.latLng.lng);
      }
    },
    [onMapClick]
  );

  return (
    <Map
      defaultCenter={center || SF_CENTER}
      defaultZoom={13}
      mapId={MAP_ID}
      gestureHandling="greedy"
      disableDefaultUI
      zoomControl
      streetViewControl={false}
      mapTypeControl={false}
      fullscreenControl={false}
      onClick={handleClick}
      className="h-full w-full"
    >
      <MapController flyTo={flyTo ?? null} />
        {pins.map((pin) => (
          <PinMarker
            key={pin.id}
            pin={pin}
            isSelected={selectedPin?.id === pin.id}
            onSelect={onSelectPin}
            onEdit={onEditPin}
            onDelete={onDeletePin}
          />
        ))}
    </Map>
  );
}
