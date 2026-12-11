import type { Candidate } from "@/lib/candidates";
import type { PinView } from "@/lib/pin-view";
import type { LatLng } from "@/lib/types";

export interface MapPadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** Imperative controls shared by the Google map and the fallback radar map. */
export interface MapHandle {
  /** Centers on `target`, zooming in to street level (or to `zoom`) if needed. */
  flyTo(target: LatLng, zoom?: number): void;
  /** Centers on `target` without changing the zoom. */
  panTo(target: LatLng): void;
  zoomBy(delta: number): void;
  resetView(): void;
}

export type Selection = { kind: "pin"; id: string } | { kind: "lead"; id: string };

export interface MapLayerProps {
  /** Verified sightings to draw, already filtered. */
  pins: PinView[];
  /** Unverified leads to draw; empty when the scout layer is off. */
  leads: Candidate[];
  selection: Selection | null;
  onSelectPin: (id: string) => void;
  onSelectLead: (id: string) => void;
  onClearSelection: () => void;
  userLocation: LatLng | null;
  /** When true, the next tap on the map reports a location instead of selecting. */
  placing: boolean;
  onPlace: (point: LatLng) => void;
  /** Location of the sighting currently being drafted. */
  draft: LatLng | null;
  /** Screen area covered by panels, so fly-to targets land in the visible part. */
  padding: MapPadding;
  /** Neighborhood to outline. */
  focusHood: string | null;
  /** Current flavor accent color, for map-drawn highlights. */
  accent: string;
  handleRef: React.Ref<MapHandle>;
}
