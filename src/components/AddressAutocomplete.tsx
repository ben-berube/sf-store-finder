"use client";

import { useMapsLibrary } from "@vis.gl/react-google-maps";
import { useEffect, useEffectEvent, useRef } from "react";
import { SF_BBOX } from "@/lib/geo";

export interface PlaceResult {
  name: string;
  address: string;
  lat: number;
  lng: number;
}

/**
 * Google Places autocomplete, biased to San Francisco. Only rendered when a
 * Google Maps key is configured (it needs the APIProvider above it).
 */
export function AddressAutocomplete({
  onPlaceSelect,
  placeholder,
  className,
}: {
  onPlaceSelect: (place: PlaceResult) => void;
  placeholder?: string;
  className?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const places = useMapsLibrary("places");
  const handleSelect = useEffectEvent(onPlaceSelect);

  useEffect(() => {
    if (!places || !inputRef.current) return;
    const [west, south, east, north] = SF_BBOX;

    const autocomplete = new places.Autocomplete(inputRef.current, {
      componentRestrictions: { country: "us" },
      fields: ["formatted_address", "geometry", "name"],
      types: ["establishment", "geocode"],
      bounds: { north, south, east, west },
    });

    autocomplete.addListener("place_changed", () => {
      const place = autocomplete.getPlace();
      if (!place.geometry?.location) return;
      handleSelect({
        name: place.name || "",
        address: place.formatted_address || "",
        lat: place.geometry.location.lat(),
        lng: place.geometry.location.lng(),
      });
    });

    return () => google.maps.event.clearInstanceListeners(autocomplete);
  }, [places]);

  return (
    <input
      ref={inputRef}
      type="text"
      autoComplete="off"
      placeholder={placeholder ?? "Search for a store or address"}
      className={className}
    />
  );
}
