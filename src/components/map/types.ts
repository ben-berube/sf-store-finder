import type { Candidate } from "@/lib/candidates";
import type { BBox } from "@/lib/geo";
import type { LatLng, Pin } from "@/lib/types";
import type { Padding } from "./engine";

/** Imperative controls shared by the built-in map and the Google map. */
export interface MapHandle {
  flyTo(point: LatLng, zoom?: number): void;
  fitBounds(bbox: BBox, maxZoom?: number): void;
  /** Centre of the area not covered by panels. */
  getCenter(): LatLng;
  getZoom(): number;
  zoomBy(delta: number): void;
  reset(): void;
}

export interface MapViewProps {
  ref: React.Ref<MapHandle>;
  /** Verified sightings to draw as full markers. */
  pins: Pin[];
  /** Unverified leads to draw as hollow rings. */
  leads: Candidate[];
  selectedPinId: string | null;
  activeLeadId: string | null;
  /** Sighting to crown as the best price in view. */
  bestPinId: string | null;
  /** Active flavor filter: matching markers pick up the accent. */
  flavorActive: boolean;
  highlightHoodId: string | null;
  userLocation: LatLng | null;
  /** Spot chosen for a sighting that is still being written. */
  draft: LatLng | null;
  /** Screen area covered by panels, so targets centre in what is visible. */
  padding: Padding;
  /** Where the data attribution sits, clear of the panels. */
  attributionInset: { left: number; bottom: number };
  /** Shows a crosshair for choosing a location by moving the map. */
  placing: boolean;
  accent: string;
  now: number;
  onSelectPin(id: string): void;
  onSelectLead(id: string): void;
  onBackgroundClick(): void;
}

export type ZoomTier = "far" | "mid" | "near";

export function zoomTier(zoom: number): ZoomTier {
  return zoom < 12.6 ? "far" : zoom < 14.4 ? "mid" : "near";
}
