"use client";

import { AdvancedMarker, ColorScheme, Map, useMap } from "@vis.gl/react-google-maps";
import { useEffect, useImperativeHandle, useMemo, useState } from "react";
import { useSolar } from "@/hooks/useSolar";
import type { Candidate } from "@/lib/candidates";
import { SF_BOUNDS, SF_HOME, latFromWorldY, lngFromWorldX, worldX, worldY } from "@/lib/geo";
import { neighborhoodByName } from "@/lib/neighborhoods";
import { solar } from "@/lib/solar/store";
import type { LatLng } from "@/lib/types";
import { Beacon, Blip } from "./markers";
import type { MapLayerProps, MapPadding } from "./types";

const MAP_ID = process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID || "zyn-finder-map";
const HOME_ZOOM = 13;
/** DOM markers are expensive on Google Maps, so only the leads closest to the view center are drawn. */
const MAX_LEAD_MARKERS = 220;
const MIN_LEAD_ZOOM = 13;

const RESTRICTION = {
  latLngBounds: {
    west: SF_BOUNDS.west - 0.12,
    east: SF_BOUNDS.east + 0.12,
    south: SF_BOUNDS.south - 0.08,
    north: SF_BOUNDS.north + 0.08,
  },
  strictBounds: false,
};

interface ViewState {
  bounds: { west: number; south: number; east: number; north: number };
  center: LatLng;
  zoom: number;
}

/** Map center that puts `target` in the middle of the area not covered by panels. */
function paddedCenter(target: LatLng, zoom: number, padding: MapPadding): LatLng {
  const scale = Math.pow(2, zoom);
  const x = worldX(target.lng) * scale - (padding.left - padding.right) / 2;
  const y = worldY(target.lat) * scale - (padding.top - padding.bottom) / 2;
  return { lat: latFromWorldY(y / scale), lng: lngFromWorldX(x / scale) };
}

function visibleLeads(leads: Candidate[], view: ViewState | null): Candidate[] {
  if (!view || view.zoom < MIN_LEAD_ZOOM) return [];
  const { bounds, center } = view;
  const inView = leads.filter(
    (lead) =>
      lead.lat >= bounds.south &&
      lead.lat <= bounds.north &&
      lead.lng >= bounds.west &&
      lead.lng <= bounds.east
  );
  if (inView.length <= MAX_LEAD_MARKERS) return inView;
  return inView
    .map((lead) => ({
      lead,
      distance: Math.hypot(lead.lat - center.lat, (lead.lng - center.lng) * 0.79),
    }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, MAX_LEAD_MARKERS)
    .map((entry) => entry.lead);
}

export default function GoogleMapView({
  pins,
  leads,
  selection,
  onSelectPin,
  onSelectLead,
  onClearSelection,
  userLocation,
  placing,
  onPlace,
  draft,
  padding,
  focusHood,
  handleRef,
}: MapLayerProps) {
  const map = useMap();
  const [view, setView] = useState<ViewState | null>(null);
  // Google fixes a map's color scheme when it is created, so the map is
  // re-created when the ink polarity changes, at the camera it had.
  const { polarity } = useSolar();

  useImperativeHandle(
    handleRef,
    () => ({
      flyTo(target, zoom) {
        if (!map) return;
        const nextZoom = zoom ?? Math.max(map.getZoom() ?? HOME_ZOOM, 15);
        map.setZoom(nextZoom);
        map.panTo(paddedCenter(target, nextZoom, padding));
      },
      panTo(target) {
        if (!map) return;
        map.panTo(paddedCenter(target, map.getZoom() ?? HOME_ZOOM, padding));
      },
      zoomBy(delta) {
        if (!map) return;
        map.setZoom((map.getZoom() ?? HOME_ZOOM) + Math.sign(delta));
      },
      resetView() {
        if (!map) return;
        map.setZoom(HOME_ZOOM);
        map.panTo(paddedCenter(SF_HOME, HOME_ZOOM, padding));
      },
    }),
    [map, padding]
  );

  useEffect(() => {
    if (!map) return;
    map.setOptions({ draggableCursor: placing ? "crosshair" : null });
  }, [map, placing]);

  // Outline the focused neighborhood with a native polygon.
  useEffect(() => {
    if (!map || !focusHood) return;
    const hood = neighborhoodByName(focusHood);
    if (!hood) return;
    const paths = hood.rings.map((ring) => {
      const path: LatLng[] = [];
      for (let i = 0; i < ring.length; i += 2) path.push({ lng: ring[i], lat: ring[i + 1] });
      return path;
    });
    const polygon = new google.maps.Polygon({
      map,
      paths,
      clickable: false,
      strokeOpacity: 0.9,
      strokeWeight: 1.6,
      fillOpacity: 0.12,
    });
    let color = "";
    const stopFrames = solar.onFrame((theme) => {
      if (theme.map.accent === color) return;
      color = theme.map.accent;
      polygon.setOptions({ strokeColor: color, fillColor: color });
    });
    return () => {
      stopFrames();
      polygon.setMap(null);
    };
  }, [map, focusHood]);

  const selectedPinId = selection?.kind === "pin" ? selection.id : null;
  const selectedLeadId = selection?.kind === "lead" ? selection.id : null;

  const leadMarkers = useMemo(() => {
    const visible = visibleLeads(leads, view);
    if (selectedLeadId && !visible.some((lead) => lead.id === selectedLeadId)) {
      const selected = leads.find((lead) => lead.id === selectedLeadId);
      if (selected) return [...visible, selected];
    }
    return visible;
  }, [leads, view, selectedLeadId]);

  return (
    <Map
      key={polarity}
      defaultCenter={view?.center ?? SF_HOME}
      defaultZoom={view?.zoom ?? HOME_ZOOM}
      mapId={MAP_ID}
      colorScheme={polarity === "day" ? ColorScheme.LIGHT : ColorScheme.DARK}
      backgroundColor={solar.currentTheme().map.waterOuter}
      gestureHandling="greedy"
      disableDefaultUI
      clickableIcons={false}
      minZoom={11}
      maxZoom={20}
      restriction={RESTRICTION}
      className="absolute inset-0"
      onClick={(event) => {
        const point = event.detail.latLng;
        if (placing && point) onPlace(point);
        else if (!placing) onClearSelection();
      }}
      onCameraChanged={(event) => {
        const { bounds, center, zoom } = event.detail;
        setView({ bounds, center, zoom });
      }}
    >
      {leadMarkers.map((lead) => {
        const selected = lead.id === selectedLeadId;
        return (
          <AdvancedMarker
            key={lead.id}
            position={lead}
            anchorLeft="-50%"
            anchorTop="-50%"
            zIndex={selected ? 29 : 1}
            clickable={!placing}
            onClick={() => onSelectLead(lead.id)}
          >
            <div className="relative">
              <Blip name={lead.name} selected={selected} />
              {selected && <span className="marker-label">{lead.name}</span>}
            </div>
          </AdvancedMarker>
        );
      })}

      {pins.map((pinView) => {
        const selected = pinView.pin.id === selectedPinId;
        return (
          <AdvancedMarker
            key={pinView.pin.id}
            position={{ lat: pinView.pin.lat, lng: pinView.pin.lng }}
            anchorLeft="-50%"
            anchorTop="-50%"
            zIndex={selected ? 30 : pinView.matchesFlavor ? 12 : pinView.fresh ? 11 : 10}
            clickable={!placing}
            onClick={() => onSelectPin(pinView.pin.id)}
          >
            <div className="relative">
              <Beacon view={pinView} selected={selected} />
              {selected && <span className="marker-label">{pinView.pin.name}</span>}
            </div>
          </AdvancedMarker>
        );
      })}

      {userLocation && (
        <AdvancedMarker position={userLocation} anchorLeft="-50%" anchorTop="-50%" zIndex={20}>
          <span className="user-dot" />
        </AdvancedMarker>
      )}

      {draft && (
        <AdvancedMarker position={draft} anchorLeft="-50%" anchorTop="-50%" zIndex={40}>
          <span className="draft-pin" />
        </AdvancedMarker>
      )}
    </Map>
  );
}
