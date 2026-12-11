"use client";

import {
  AdvancedMarker,
  AdvancedMarkerAnchorPoint,
  Map as GoogleMap,
  useMap,
} from "@vis.gl/react-google-maps";
import { useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { UNVERIFIED_LABEL, type Candidate } from "@/lib/candidates";
import { offsetByPixels, SF_BBOX, SF_CENTER, type BBox } from "@/lib/geo";
import { neighborhoodById } from "@/lib/neighborhoods";
import type { LatLng } from "@/lib/types";
import { PinMarker } from "./PinMarker";
import { zoomTier, type MapViewProps } from "./types";

const MAP_ID = "zyn-finder-map";
/** Advanced markers are DOM nodes, so only the leads in view are mounted. */
const MAX_LEADS = 220;

interface Camera {
  zoom: number;
  bounds: BBox;
  center: LatLng;
}

/** Google Maps renderer, used when NEXT_PUBLIC_GOOGLE_MAPS_API_KEY is set. */
export function GoogleMapView({
  ref,
  pins,
  leads,
  selectedPinId,
  activeLeadId,
  bestPinId,
  flavorActive,
  highlightHoodId,
  userLocation,
  draft,
  padding,
  placing,
  accent,
  now,
  onSelectPin,
  onSelectLead,
  onBackgroundClick,
}: MapViewProps) {
  const map = useMap(MAP_ID);
  const [camera, setCamera] = useState<Camera>({
    zoom: 12.6,
    bounds: SF_BBOX,
    center: SF_CENTER,
  });
  const paddingRef = useRef(padding);
  useEffect(() => {
    paddingRef.current = padding;
  }, [padding]);

  // Start on the whole city, framed inside the area the panels leave clear.
  const framed = useRef(false);
  useEffect(() => {
    if (!map || framed.current) return;
    framed.current = true;
    const [west, south, east, north] = SF_BBOX;
    const p = paddingRef.current;
    map.fitBounds(
      { west, south, east, north },
      { top: p.top + 24, right: p.right + 24, bottom: p.bottom + 24, left: p.left + 24 }
    );
  }, [map]);

  useImperativeHandle(
    ref,
    () => {
      const offset = (): [number, number] => {
        const p = paddingRef.current;
        return [(p.left - p.right) / 2, (p.top - p.bottom) / 2];
      };
      return {
        flyTo(point, zoom) {
          if (!map) return;
          const targetZoom = zoom ?? map.getZoom() ?? 14;
          const [ox, oy] = offset();
          // Shift the centre so the point lands in the uncovered area.
          map.setZoom(targetZoom);
          map.panTo(offsetByPixels(point, -ox, -oy, targetZoom));
        },
        fitBounds(bbox, maxZoom = 16) {
          if (!map) return;
          const [west, south, east, north] = bbox;
          const p = paddingRef.current;
          map.fitBounds(
            { west, south, east, north },
            { top: p.top + 24, right: p.right + 24, bottom: p.bottom + 24, left: p.left + 24 }
          );
          google.maps.event.addListenerOnce(map, "idle", () => {
            if ((map.getZoom() ?? 0) > maxZoom) map.setZoom(maxZoom);
          });
        },
        getCenter() {
          const center = map?.getCenter();
          if (!map || !center) return SF_CENTER;
          const [ox, oy] = offset();
          return offsetByPixels(
            { lat: center.lat(), lng: center.lng() },
            ox,
            oy,
            map.getZoom() ?? 13
          );
        },
        getZoom() {
          return map?.getZoom() ?? 12.6;
        },
        zoomBy(delta) {
          if (map) map.setZoom((map.getZoom() ?? 13) + delta);
        },
        reset() {
          this.fitBounds(SF_BBOX, 14);
        },
      };
    },
    [map]
  );

  useEffect(() => {
    const hood = neighborhoodById(highlightHoodId);
    if (!map || !hood) return;
    const polygon = new google.maps.Polygon({
      map,
      clickable: false,
      paths: hood.rings.map((ring) => {
        const path: google.maps.LatLngLiteral[] = [];
        for (let i = 0; i < ring.length; i += 2) path.push({ lng: ring[i], lat: ring[i + 1] });
        return path;
      }),
      strokeColor: accent,
      strokeWeight: 2,
      strokeOpacity: 0.9,
      fillColor: accent,
      fillOpacity: 0.08,
    });
    return () => polygon.setMap(null);
  }, [map, highlightHoodId, accent]);

  const visibleLeads = useMemo(() => {
    const [west, south, east, north] = camera.bounds;
    const inView: Array<{ lead: Candidate; d: number }> = [];
    for (const lead of leads) {
      if (lead.lng < west || lead.lng > east || lead.lat < south || lead.lat > north) continue;
      inView.push({
        lead,
        d: (lead.lat - camera.center.lat) ** 2 + (lead.lng - camera.center.lng) ** 2,
      });
    }
    if (inView.length > MAX_LEADS) inView.sort((a, b) => a.d - b.d).length = MAX_LEADS;
    return inView.map((entry) => entry.lead);
  }, [leads, camera]);

  return (
    <div className="absolute inset-0" data-tier={zoomTier(camera.zoom)}>
      <GoogleMap
        id={MAP_ID}
        mapId={MAP_ID}
        defaultCenter={SF_CENTER}
        defaultZoom={12.6}
        gestureHandling="greedy"
        disableDefaultUI
        clickableIcons={false}
        onClick={onBackgroundClick}
        onCameraChanged={(event) => {
          const { zoom, bounds, center } = event.detail;
          setCamera({
            zoom,
            center,
            bounds: [bounds.west, bounds.south, bounds.east, bounds.north],
          });
        }}
        className="h-full w-full"
      >
        {visibleLeads.map((lead) => (
          <AdvancedMarker
            key={lead.id}
            position={lead}
            anchorPoint={AdvancedMarkerAnchorPoint.CENTER}
            title={`${lead.name} — ${UNVERIFIED_LABEL}`}
            zIndex={lead.id === activeLeadId ? 5 : 1}
            onClick={() => onSelectLead(lead.id)}
          >
            <div className="lead-ring" data-active={lead.id === activeLeadId} />
          </AdvancedMarker>
        ))}

        {pins.map((pin) => (
          <AdvancedMarker
            key={pin.id}
            position={pin}
            zIndex={pin.id === selectedPinId ? 30 : pin.id === bestPinId ? 20 : 10}
          >
            <div className="gmarker">
              <PinMarker
                pin={pin}
                selected={pin.id === selectedPinId}
                best={pin.id === bestPinId}
                match={flavorActive}
                now={now}
                onSelect={onSelectPin}
              />
            </div>
          </AdvancedMarker>
        ))}

        {draft && (
          <AdvancedMarker position={draft} anchorPoint={AdvancedMarkerAnchorPoint.CENTER} zIndex={50}>
            <div
              className="h-[19px] w-[19px] rounded-full border-[3px] border-white"
              style={{ background: accent, boxShadow: `0 0 0 10px ${accent}33` }}
            />
          </AdvancedMarker>
        )}

        {userLocation && (
          <AdvancedMarker
            position={userLocation}
            anchorPoint={AdvancedMarkerAnchorPoint.CENTER}
            zIndex={40}
          >
            <div className="h-4 w-4 rounded-full border-[2.5px] border-white bg-[#2577EB] shadow-[0_0_0_8px_rgba(37,119,235,0.16)]" />
          </AdvancedMarker>
        )}
      </GoogleMap>

      {placing && (
        <div
          className="crosshair"
          style={{
            left: `calc(50% + ${(padding.left - padding.right) / 2}px)`,
            top: `calc(50% + ${(padding.top - padding.bottom) / 2}px)`,
          }}
        />
      )}
    </div>
  );
}
