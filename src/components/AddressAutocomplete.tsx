"use client";

import { useEffect, useRef } from "react";
import { useMapsLibrary } from "@vis.gl/react-google-maps";

export interface PlaceResult {
  name: string;
  address: string;
  lat: number;
  lng: number;
}

export default function AddressAutocomplete({
  onPlaceSelect,
  placeholder,
  className,
}: {
  onPlaceSelect: (place: PlaceResult) => void;
  placeholder?: string;
  className?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const callbackRef = useRef(onPlaceSelect);
  callbackRef.current = onPlaceSelect;

  const places = useMapsLibrary("places");

  useEffect(() => {
    if (!places || !inputRef.current) return;

    const autocomplete = new places.Autocomplete(inputRef.current, {
      componentRestrictions: { country: "us" },
      fields: ["formatted_address", "geometry", "name"],
      types: ["establishment", "geocode"],
      bounds: {
        north: 37.84,
        south: 37.7,
        east: -122.35,
        west: -122.52,
      },
    });

    autocomplete.addListener("place_changed", () => {
      const place = autocomplete.getPlace();
      if (place.geometry?.location) {
        callbackRef.current({
          name: place.name || "",
          address: place.formatted_address || "",
          lat: place.geometry.location.lat(),
          lng: place.geometry.location.lng(),
        });
      }
    });

    return () => {
      google.maps.event.clearInstanceListeners(autocomplete);
    };
  }, [places]);

  return (
    <input
      ref={inputRef}
      type="text"
      placeholder={placeholder || "Search for a store or address..."}
      className={className}
    />
  );
}
