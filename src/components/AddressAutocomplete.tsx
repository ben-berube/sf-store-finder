"use client";

import { useMapsLibrary } from "@vis.gl/react-google-maps";
import { useEffect, useEffectEvent, useRef } from "react";
import { SF_BOUNDS } from "@/lib/geo";

export interface PlaceResult {
  name: string;
  address: string;
  lat: number;
  lng: number;
}

/** Address field backed by Google Places Autocomplete. Must render inside an `APIProvider`. */
export default function AddressAutocomplete({
  value,
  onChange,
  onPlaceSelect,
  placeholder,
  className,
  id,
}: {
  value: string;
  onChange: (value: string) => void;
  onPlaceSelect: (place: PlaceResult) => void;
  placeholder?: string;
  className?: string;
  id?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const places = useMapsLibrary("places");
  const handlePlace = useEffectEvent(onPlaceSelect);

  useEffect(() => {
    // Accounts without the classic Autocomplete widget still get a plain address field.
    if (!places?.Autocomplete || !inputRef.current) return;

    const autocomplete = new places.Autocomplete(inputRef.current, {
      componentRestrictions: { country: "us" },
      fields: ["formatted_address", "geometry", "name"],
      types: ["establishment", "geocode"],
      bounds: SF_BOUNDS,
    });

    const listener = autocomplete.addListener("place_changed", () => {
      const place = autocomplete.getPlace();
      if (place.geometry?.location) {
        handlePlace({
          name: place.name || "",
          address: place.formatted_address || "",
          lat: place.geometry.location.lat(),
          lng: place.geometry.location.lng(),
        });
      }
    });

    return () => {
      listener.remove();
      google.maps.event.clearInstanceListeners(autocomplete);
    };
  }, [places]);

  return (
    <input
      ref={inputRef}
      id={id}
      type="text"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder || "Search for a store or address…"}
      className={className}
      autoComplete="off"
    />
  );
}
